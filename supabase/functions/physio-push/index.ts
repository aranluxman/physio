/**
 * physio-push — Web Push for My First Physio.
 *
 *   init    Ensure a VAPID keypair exists and return the public half. The
 *           private key is generated here and written straight to
 *           physio_server_config — never in the repo, never in a build.
 *           Auth: a signed-in user token.
 *
 *   test    Send a sample notification to the caller's own devices.
 *           Auth: a signed-in user token.
 *
 *   remind  Cron target, every 5 minutes. Sends the reminder times people set
 *           on their routines, plus one evening nudge if something is still
 *           owed. What to say is decided in reminders.ts.
 *           Auth: a 32-byte shared secret generated inside the database.
 *
 * Platform JWT verification is off: both paths authenticate themselves, and
 * the cron caller has no user JWT to present.
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { messagesDue, type Message, type Routine } from './reminders.ts';

const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

// supabase-js always sends x-client-info alongside authorization and apikey;
// a preflight that does not allow it is rejected and the browser reports
// "Failed to send a request to the Edge Function".
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, x-reminder-secret',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  });

async function getConfig(db: any, key: string): Promise<string | null> {
  const { data } = await db.from('physio_server_config').select('value').eq('key', key).maybeSingle();
  return data?.value ?? null;
}

async function setConfig(db: any, key: string, value: string) {
  await db.from('physio_server_config').upsert({ key, value }, { onConflict: 'key' });
}

async function ensureKeys(db: any) {
  let pub = await getConfig(db, 'vapid_public_key');
  let priv = await getConfig(db, 'vapid_private_key');
  if (!pub || !priv) {
    const keys = webpush.generateVAPIDKeys();
    pub = keys.publicKey;
    priv = keys.privateKey;
    await setConfig(db, 'vapid_public_key', pub);
    await setConfig(db, 'vapid_private_key', priv);
    if (!(await getConfig(db, 'vapid_subject'))) {
      await setConfig(db, 'vapid_subject', 'mailto:physio@example.com');
    }
  }
  return { publicKey: pub as string, privateKey: priv as string };
}

function localDate(tz: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
  } catch { return new Intl.DateTimeFormat('en-CA').format(now); }
}

/** "HH:MM" on the wall clock in `tz`. */
function localTime(tz: string, now = new Date()): string {
  const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...options }).format(now);
  } catch { return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(now); }
}

interface Subscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  timezone: string;
  failure_count: number;
}

/** Send to one device. Drops devices that have gone away for good. */
async function deliver(db: any, sub: Subscription, message: Omit<Message, 'slot'>): Promise<string | null> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(message),
      { TTL: 3600, timeout: 10_000 },
    );
    await db.from('physio_push_subscriptions')
      .update({ last_sent_at: new Date().toISOString(), failure_count: 0 }).eq('id', sub.id);
    return null;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    const failures = (sub.failure_count ?? 0) + 1;
    if (status === 404 || status === 410 || failures >= 5) {
      await db.from('physio_push_subscriptions').delete().eq('id', sub.id);
      return `${sub.id}: removed (${status ?? 'error'})`;
    }
    await db.from('physio_push_subscriptions').update({ failure_count: failures }).eq('id', sub.id);
    return `${sub.id}: ${status ?? 'error'}`;
  }
}

/** PostgREST returns at most 1000 rows a call, so page until one comes up short. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return rows;
  }
}

/** Work out and send everything due for one person right now. */
async function remindPerson(db: any, userId: string, subs: Subscription[], dryRun: boolean) {
  // Someone with a phone and a laptop hears once, on the newest device's clock.
  const tz = subs[subs.length - 1].timezone || 'America/Toronto';
  const today = localDate(tz);

  const [{ data: profile }, { data: routines }, { data: skips }] = await Promise.all([
    db.from('physio_profiles').select('daily_reminder').eq('user_id', userId).maybeSingle(),
    db.from('physio_exercises').select('*').eq('user_id', userId).eq('is_active', true).is('archived_at', null),
    db.from('physio_skips').select('exercise_id').eq('user_id', userId).eq('skipped_on', today),
  ]);
  if (!routines?.length) return { sent: 0, problems: [], would: [] };

  const since = new Date(Date.parse(today) - 31 * 86_400_000).toISOString().slice(0, 10);
  const rows = await all<{ exercise_id: string; completed_on: string }>((from, to) =>
    db.from('physio_logs').select('exercise_id, completed_on')
      .eq('user_id', userId).gte('completed_on', since).order('id').range(from, to));
  const logs = new Map<string, string[]>();
  for (const l of rows) logs.set(l.exercise_id, [...(logs.get(l.exercise_id) ?? []), l.completed_on]);

  const due = messagesDue({
    routines: routines as Routine[],
    logs,
    hidden: new Set((skips ?? []).map((s: { exercise_id: string }) => s.exercise_id)),
    today,
    now: localTime(tz),
    // No profile row yet means onboarding is not finished: use the default.
    dailyAt: profile ? profile.daily_reminder?.slice(0, 5) ?? null : '19:00',
  });
  if (dryRun) return { sent: 0, problems: [], would: due };

  let sent = 0;
  const problems: string[] = [];
  for (const { slot, ...message } of due) {
    // Claim the slot first. If two runs overlap, only one insert succeeds.
    const { error } = await db.from('physio_reminder_log').insert({ user_id: userId, sent_on: today, slot });
    if (error) continue;
    const results = await Promise.all(subs.map((sub) => deliver(db, sub, message)));
    problems.push(...results.filter((r): r is string => r !== null));
    if (results.some((r) => r === null)) sent++;
    // Nothing got through: give the slot back so the next run can try again.
    else await db.from('physio_reminder_log').delete().match({ user_id: userId, sent_on: today, slot });
  }
  return { sent, problems, would: [] };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const db = admin();
  let body: { action?: string; dryRun?: boolean } = {};
  try { body = await req.json(); } catch { /* empty body is fine for cron */ }
  const action = body.action ?? 'remind';

  if (action === 'init' || action === 'test') {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data } = await db.auth.getUser(token);
    if (!data?.user) return json({ error: 'sign-in required' }, 401);
    const keys = await ensureKeys(db);
    if (action === 'init') return json({ publicKey: keys.publicKey });

    webpush.setVapidDetails(
      (await getConfig(db, 'vapid_subject')) ?? 'mailto:physio@example.com', keys.publicKey, keys.privateKey);
    const { data: mine } = await db.from('physio_push_subscriptions').select('*')
      .eq('user_id', data.user.id).limit(10);
    const results = await Promise.all((mine ?? []).map((sub: Subscription) => deliver(db, sub, {
      title: 'Reminders are working', body: 'This is what they will look like.', url: '/', tag: 'physio-test',
    })));
    return json({ sent: results.filter((r) => r === null).length, devices: results.length });
  }
  if (action !== 'remind') return json({ error: 'unknown action' }, 400);

  const expected = await getConfig(db, 'reminder_secret');
  if (!expected || (req.headers.get('x-reminder-secret') ?? '') !== expected) {
    return json({ error: 'forbidden' }, 403);
  }

  const { publicKey, privateKey } = await ensureKeys(db);
  webpush.setVapidDetails(
    (await getConfig(db, 'vapid_subject')) ?? 'mailto:physio@example.com', publicKey, privateKey);

  const subs = await all<Subscription>((from, to) =>
    db.from('physio_push_subscriptions').select('*').order('created_at').order('id').range(from, to));
  const people = new Map<string, Subscription[]>();
  for (const sub of subs) people.set(sub.user_id, [...(people.get(sub.user_id) ?? []), sub]);

  let sent = 0;
  const problems: string[] = [];
  const would: unknown[] = [];
  const queue = [...people];
  // Ten at a time: quick enough for thousands of people, gentle on the database.
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        const result = await remindPerson(db, next[0], next[1], body.dryRun === true);
        sent += result.sent;
        problems.push(...result.problems);
        would.push(...result.would);
      } catch (err) {
        // One person's bad data must not silence everyone else.
        problems.push(`${next[0]}: ${(err as Error)?.message ?? 'error'}`);
      }
    }
  }));

  // The log only needs to cover "already sent today", in any timezone.
  await db.from('physio_reminder_log').delete()
    .lt('sent_on', new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10));

  return json({ people: people.size, sent, problems, ...(body.dryRun ? { would } : {}) });
});
