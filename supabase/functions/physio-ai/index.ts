/**
 * physio-ai — the AI behind My First Physio.
 *
 *   scan     Photo or text of an exercise plan -> routines to check and save.
 *   chat     The coach. Can also turn "what my physio said" into notes,
 *            routines and an appointment, again to check and save.
 *   summary  A short progress write-up for the physio report.
 *
 * Nothing here writes to a person's data: the app shows every suggestion and
 * the person saves it. Photos are passed to the model and never stored.
 *
 * Every action needs a signed-in user who has agreed to AI use, and spends one
 * of their daily uses (physio_ai_take). Needs the secret OPENAI_API_KEY;
 * OPENAI_MODEL is optional.
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { CHAT, SCAN, SUMMARY, MAX_TEXT, MAX_TURNS, hasRedFlag, inputProblem } from './rules.ts';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  });

type Content = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail: 'high' } })[];
interface Turn { role: 'system' | 'user' | 'assistant'; content: Content }

async function ask(task: { name: string; schema: unknown }, messages: Turn[], maxTokens: number) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini',
      messages,
      temperature: 0.2,
      max_tokens: maxTokens,
      response_format: {
        type: 'json_schema',
        json_schema: { name: task.name, strict: true, schema: task.schema },
      },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const choice = (await res.json()).choices?.[0];
  if (choice?.message?.refusal) return null;
  if (choice?.finish_reason === 'length') throw new Error('OpenAI answer was cut off');
  return JSON.parse(choice?.message?.content ?? '');
}

function withImages(text: string, images: string[]): Content {
  if (!images.length) return text;
  return [
    { type: 'text', text: text || 'Here is a photo.' },
    ...images.map((url) => ({ type: 'image_url' as const, image_url: { url, detail: 'high' as const } })),
  ];
}

/** What the model may know about the person: their answers, list and recent days. */
async function context(db: any, userId: string, today: string, days: number): Promise<string> {
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const [{ data: profile }, { data: routines }, { data: logs }, { data: notes }] = await Promise.all([
    db.from('physio_profiles').select('*').eq('user_id', userId).maybeSingle(),
    db.from('physio_exercises').select('*').eq('user_id', userId).order('display_order').limit(100),
    db.from('physio_logs').select('exercise_id, completed_on, pain_level, notes')
      .eq('user_id', userId).gte('completed_on', since).order('completed_on', { ascending: false }).limit(1000),
    db.from('physio_therapist_notes').select('body, category, noted_on')
      .eq('user_id', userId).order('noted_on', { ascending: false }).limit(25),
  ]);

  const names = new Map((routines ?? []).map((r: any) => [r.id, r.name]));
  const live = (routines ?? []).filter((r: any) => !r.archived_at);
  const byDay = new Map<string, { done: string[]; pain: number[]; notes: string[] }>();
  for (const l of logs ?? []) {
    const day = byDay.get(l.completed_on) ?? { done: [], pain: [], notes: [] };
    day.done.push(String(names.get(l.exercise_id) ?? 'a removed routine'));
    if (l.pain_level !== null) day.pain.push(l.pain_level);
    if (l.notes) day.notes.push(String(l.notes).slice(0, 200));
    byDay.set(l.completed_on, day);
  }

  return JSON.stringify({
    today,
    person: profile && {
      sex: profile.sex,
      age: profile.age_band === '13_17' ? '13 to 17' : '18 or older',
      injured: profile.injured_areas,
      what_happened: profile.injury_detail,
      goals: profile.goals,
      wants_to: profile.purpose,
    },
    routines: live.map((r: any) => ({
      name: r.name, kind: r.kind, how: r.description, frequency: r.frequency,
      per_day: r.sessions_per_day, weekdays: r.days_of_week, every_n_days: r.interval_days,
      per_week: r.weekly_target_min, sets: r.target_sets, reps: r.target_reps,
      hold_seconds: r.hold_seconds, load_lbs: r.load_lbs, paused: !r.is_active,
    })),
    physio_notes: notes ?? [],
    days_covered: days,
    days_with_sessions: [...byDay].map(([date, d]) => ({ date, ...d })),
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth } = await db.auth.getUser(token);
  if (!auth?.user) return json({ error: 'Sign in first.' }, 401);
  const userId = auth.user.id;

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'That request could not be read.' }, 400); }
  if (!['scan', 'chat', 'summary'].includes(body?.action)) return json({ error: 'Unknown action.' }, 400);

  if (body.action !== 'summary') {
    const problem = inputProblem(body.text, body.images);
    if (problem) return json({ error: problem }, 400);
  }
  if (!Deno.env.get('OPENAI_API_KEY')) return json({ error: 'The AI is not set up yet.' }, 503);

  const { data: profile } = await db.from('physio_profiles').select('ai_consent_at').eq('user_id', userId).maybeSingle();
  if (!profile?.ai_consent_at) return json({ error: 'Turn on AI features first.' }, 403);

  const { data: left, error: takeError } = await db.rpc('physio_ai_take', { p_user_id: userId });
  if (takeError) { console.error('physio_ai_take', takeError.message); return json({ error: 'The AI is not available right now.' }, 500); }
  if (left === -1) return json({ error: "You've used today's AI limit. It resets tomorrow." }, 429);
  if (left === -2) return json({ error: 'The AI is busy today. Try again tomorrow.' }, 429);

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const images: string[] = body.images ?? [];
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? '') ? body.today : new Date().toISOString().slice(0, 10);

  try {
    if (body.action === 'scan') {
      const result = await ask(SCAN, [
        { role: 'system', content: SCAN.system },
        { role: 'user', content: withImages(text, images) },
      ], 6000);
      return json({ routines: result?.routines ?? [], unclear: result?.unclear ?? null, left });
    }

    if (body.action === 'summary') {
      const days = Math.min(84, Math.max(7, Math.round(Number(body.days) || 28)));
      const result = await ask(SUMMARY, [
        { role: 'system', content: SUMMARY.system },
        { role: 'user', content: await context(db, userId, today, days) },
      ], 600);
      return json({ summary: result?.summary ?? '', left });
    }

    const history: Turn[] = (Array.isArray(body.history) ? body.history : [])
      .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.body === 'string')
      .slice(-MAX_TURNS)
      .map((m: any) => ({ role: m.role, content: m.body.slice(0, MAX_TEXT) }));
    const result = await ask(CHAT, [
      { role: 'system', content: CHAT.system },
      { role: 'system', content: `What the app knows about this person:\n${await context(db, userId, today, 21)}` },
      ...history,
      { role: 'user', content: withImages(text, images) },
    ], 5000);
    if (!result) {
      return json({
        reply: "I can't help with that one. Your physio or doctor is the right person to ask.",
        urgent: hasRedFlag(text), notes: [], routines: [], appointment: null, left,
      });
    }
    return json({ ...result, urgent: result.urgent === true || hasRedFlag(text), left });
  } catch (err) {
    // Log the cause for us; tell the person something they can act on.
    console.error('physio-ai', body.action, (err as Error)?.message);
    return json({ error: 'The AI did not answer. Try again in a minute.', urgent: hasRedFlag(text) }, 502);
  }
});
