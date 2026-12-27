# My First Physio

Turn the exercise sheet from your physio into a daily checklist, get reminded, and send
your physio your progress. Works on phones and laptops.

- **App**: Next.js 14 (TypeScript, Tailwind), exported as a static site.
- **Backend**: Supabase (Postgres, sign-in, two Edge Functions). Row level security keeps
  every person's data private to them.
- **AI**: OpenAI, called only from an Edge Function.
- **Hosting**: Cloudflare Pages, which builds `main`. **Merging to `main` puts it live.**

## What is in it

| Page | What it does |
| --- | --- |
| Sign in | Email link, a code from the same email, Google, or a password |
| Onboarding | About you, what's injured, goals, the point of it all, your physio, first routine |
| **Today** `/` | What is due, tick it off, log pain and how it felt, hide something for today |
| **Workouts** `/workouts/` | Upload a routine from a photo, add by hand, edit, pause, delete, set days and reminders |
| **History** `/history/` | Streaks, pain chart, PDF report for your physio, export and import |
| **Coach** `/coach/` | AI chat that logs what your physio said, plus your physio notes |
| Settings `/profile/` | Change answers, reminders, AI on or off, sign out, delete my data |
| Privacy `/privacy/` | What is kept and who sees it. Opens without signing in |

### How schedules work

| How often | Rule |
| --- | --- |
| Every day | Due daily, once or several times |
| Certain days | Due only on those weekdays |
| Times a week | Counts full days, Monday to Sunday. Optional once the minimum is met |
| Every few days | Due when that many days have passed since the last one |
| When I need it | Never due, always there to log |

Hiding a routine for today, or pausing it, never breaks a streak. Deleting one keeps its
history until you delete it for good. All dates use the phone's own time zone.

## Put it live

**Do these in order.** The new app needs the new database tables, so merging first breaks
the live site.

### 1. Database

Supabase dashboard, **SQL Editor**. For a new project, run
[`supabase/schema.sql`](supabase/schema.sql) first. Then, for every project, run
[`supabase/migrations/20261227000000_my_first_physio.sql`](supabase/migrations/20261227000000_my_first_physio.sql).
Both are safe to run twice, and existing data stays.

If the project is only for this app, also run this, so "Delete my data" removes the sign-in too:

```sql
insert into public.physio_server_config (key, value) values ('dedicated_project', 'true')
on conflict (key) do update set value = excluded.value;
```

### 2. Edge Functions

Deploy both with JWT verification off. They check who is calling themselves.

```bash
npx supabase functions deploy physio-push --no-verify-jwt --project-ref YOUR_PROJECT_REF
```

```bash
npx supabase functions deploy physio-ai --no-verify-jwt --project-ref YOUR_PROJECT_REF
```

Then add the secret `OPENAI_API_KEY` under **Edge Functions, Secrets**. `OPENAI_MODEL` is
optional.

Each person gets 20 AI uses a day, and everyone together gets 500. To change that, set
`ai_daily_limit` or `ai_global_daily_limit` in `physio_server_config`. Set a monthly spending
limit in OpenAI as well.

### 3. Reminder job

Reminders need `physio-push` called every 5 minutes. If the job `physio-daily-reminder`
already exists (it ran hourly), change its timing:

```sql
select cron.alter_job(jobid, schedule := '*/5 * * * *')
from cron.job where jobname = 'physio-daily-reminder';
```

On a new project, turn on the `pg_cron` and `pg_net` extensions, then:

```sql
insert into public.physio_server_config (key, value)
values ('reminder_secret', encode(gen_random_bytes(32), 'hex')) on conflict (key) do nothing;

select cron.schedule('physio-daily-reminder', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/physio-push',
    headers := jsonb_build_object('content-type', 'application/json', 'x-reminder-secret',
      (select value from public.physio_server_config where key = 'reminder_secret')),
    body := '{"action":"remind"}'::jsonb);
$$);
```

### 4. Sign-in

In Supabase, **Authentication**:

1. **URL Configuration**: set the Site URL and add your live address to Redirect URLs.
2. **Email templates**: add `Your code: {{ .Token }}` to both *Magic link* and *Confirm
   signup*. On an iPhone the link opens Safari, not the installed app, so people need the code.
3. **SMTP**: connect a real email sender. The built-in one only sends a few emails an hour.
4. **Google**: create an OAuth client in Google Cloud and paste its ID and secret under
   Providers, Google. The button appears by itself once this is on.
5. Make sure new sign-ups are allowed.

### 5. App

The project URL and anon key are in [`src/lib/supabase.ts`](src/lib/supabase.ts). Both are
public by design. **Never** put the `service_role` or `secret` key there. For a contact
address on the privacy page, set `NEXT_PUBLIC_CONTACT_EMAIL` in Cloudflare Pages. Then merge
to `main`.

## Sharing a Supabase project with other apps

Everything here starts with `physio_`, so names don't clash. But everyone who signs up gets a
login on the whole project, and the public key in this site works for all of it. Check that no
other app's tables or storage buckets are open to `anon` or `authenticated` before you open
sign-ups. A separate project avoids the problem.

## Work on it

```bash
npm install
```

```bash
npm run dev
```

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Types |
| `npm test` | Schedules, streaks, reminders, import and export, AI rules, PDF report, colour contrast |
| `npm run test:db` | The schema, migration and privacy rules, in a throwaway Postgres (needs Postgres 15+) |
| `npm run build` | The static site, into `out/` |
