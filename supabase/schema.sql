-- ============================================================================
--  My First Physio — base Supabase schema
--  Run this whole file once in: Supabase Dashboard -> SQL Editor -> New query,
--  then run every file in supabase/migrations/ in order.
--  It is idempotent: re-running it is safe.
--
--  The SQL Editor runs the whole file as one transaction, so a single failing
--  statement rolls back everything and you end up with no tables at all. This
--  file therefore avoids anything that needs ownership of `auth.users`, which
--  the SQL Editor role does not have on current Supabase projects.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Extensions
-- ---------------------------------------------------------------------------
create extension if not exists "pgcrypto";  -- gen_random_uuid()

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'physio_frequency_type') then
    create type public.physio_frequency_type as enum (
      'daily',          -- once every day
      'times_per_day',  -- N sessions every day (e.g. 3x/day)
      'every_n_days',   -- once every N days (e.g. every 2 days)
      'times_per_week', -- N-M sessions per week, day is flexible (e.g. 2x/week)
      'as_needed'       -- no schedule; done when wanted (e.g. stretches after track)
    );
  else
    -- Added later than the rest of the enum; safe to re-run.
    alter type public.physio_frequency_type add value if not exists 'as_needed';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. exercises — the prescribed regimen
-- ---------------------------------------------------------------------------
create table if not exists public.physio_exercises (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,

  name              text not null,
  category          text not null default 'General',       -- Hip Mobility, Hip Strength, ...
  description       text,                                   -- how to perform / cues

  -- scheduling rules
  frequency         public.physio_frequency_type not null,
  sessions_per_day  smallint not null default 1,            -- used by daily / times_per_day
  interval_days     smallint,                               -- used by every_n_days
  weekly_target_min smallint,                               -- used by times_per_week
  weekly_target_max smallint,                               -- used by times_per_week

  -- dosage
  target_sets       smallint,
  target_reps       smallint,
  hold_seconds      smallint,                               -- for static stretches
  load_lbs          numeric(5,1),                           -- external load, if any

  is_active         boolean not null default true,
  display_order     smallint not null default 0,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint physio_exercises_sessions_per_day_ck  check (sessions_per_day between 1 and 12),
  constraint physio_exercises_interval_days_ck     check (interval_days is null or interval_days between 1 and 30),
  constraint physio_exercises_weekly_target_ck     check (
    weekly_target_min is null
    or weekly_target_max is null
    or weekly_target_max >= weekly_target_min
  ),
  -- each frequency type must carry the fields it needs
  constraint physio_exercises_frequency_shape_ck check (
    (frequency = 'daily'          and sessions_per_day = 1)
    or (frequency = 'times_per_day'  and sessions_per_day >= 1)
    or (frequency = 'every_n_days'   and interval_days is not null)
    or (frequency = 'times_per_week' and weekly_target_min is not null)
    or (frequency = 'as_needed'      and sessions_per_day >= 1)
  )
);

create index if not exists physio_exercises_user_active_idx
  on public.physio_exercises (user_id, is_active, display_order);

-- ---------------------------------------------------------------------------
-- 3. logs — one row per completed session
-- ---------------------------------------------------------------------------
create table if not exists public.physio_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  exercise_id    uuid not null references public.physio_exercises (id) on delete cascade,

  -- the calendar day the session belongs to, in the user's own local time.
  -- The client sends this, so a late-night session is never bumped to
  -- "tomorrow" by UTC.
  completed_on   date not null default (now() at time zone 'utc')::date,
  completed_at   timestamptz not null default now(),

  -- which session of the day this is (0-based). Always 0 for once-a-day
  -- exercises; 0..2 for a 3x/day exercise.
  session_index  smallint not null default 0,

  pain_level     smallint,          -- 0 = no pain ... 10 = worst
  notes          text,

  created_at     timestamptz not null default now(),

  constraint physio_logs_pain_level_ck     check (pain_level is null or pain_level between 0 and 10),
  constraint physio_logs_session_index_ck  check (session_index between 0 and 11),
  -- ticking the same session twice is a no-op, not a duplicate row
  constraint physio_logs_unique_session_uk unique (exercise_id, completed_on, session_index)
);

create index if not exists physio_logs_user_date_idx     on public.physio_logs (user_id, completed_on desc);
create index if not exists physio_logs_exercise_date_idx on public.physio_logs (exercise_id, completed_on desc);

-- ---------------------------------------------------------------------------
-- 4. appointments — next physio visit
-- ---------------------------------------------------------------------------
create table if not exists public.physio_appointments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  title        text not null default 'Physiotherapy appointment',
  scheduled_at timestamptz not null,
  -- The clinic's timezone. `scheduled_at` is an absolute instant; this is what
  -- the app formats it in, so the card reads "5:30 PM" wherever you open it.
  timezone     text not null default 'America/Toronto',
  location     text,
  notes        text,
  created_at   timestamptz not null default now()
);

alter table public.physio_appointments
  add column if not exists timezone text not null default 'America/Toronto';

create index if not exists physio_appointments_user_time_idx
  on public.physio_appointments (user_id, scheduled_at);

-- ---------------------------------------------------------------------------
-- 5. therapist_notes — key takeaways from each session
-- ---------------------------------------------------------------------------
create table if not exists public.physio_therapist_notes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  body          text not null,
  category      text not null default 'General',  -- Focus, Status, Technique, ...
  is_pinned     boolean not null default false,
  noted_on      date not null default (now() at time zone 'utc')::date,
  display_order smallint not null default 0,
  created_at    timestamptz not null default now()
);

create index if not exists physio_therapist_notes_user_idx
  on public.physio_therapist_notes (user_id, is_pinned desc, display_order);

-- ---------------------------------------------------------------------------
-- 6. updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.physio_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists physio_exercises_set_updated_at on public.physio_exercises;
create trigger physio_exercises_set_updated_at
  before update on public.physio_exercises
  for each row execute function public.physio_set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. Row Level Security — every row is private to its owner
-- ---------------------------------------------------------------------------
alter table public.physio_exercises      enable row level security;
alter table public.physio_logs           enable row level security;
alter table public.physio_appointments   enable row level security;
alter table public.physio_therapist_notes enable row level security;

-- exercises
drop policy if exists "physio_exercises_select_own" on public.physio_exercises;
create policy "physio_exercises_select_own" on public.physio_exercises
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "physio_exercises_insert_own" on public.physio_exercises;
create policy "physio_exercises_insert_own" on public.physio_exercises
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "physio_exercises_update_own" on public.physio_exercises;
create policy "physio_exercises_update_own" on public.physio_exercises
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "physio_exercises_delete_own" on public.physio_exercises;
create policy "physio_exercises_delete_own" on public.physio_exercises
  for delete to authenticated using (auth.uid() = user_id);

-- logs (insert also verifies the exercise being logged belongs to you)
drop policy if exists "physio_logs_select_own" on public.physio_logs;
create policy "physio_logs_select_own" on public.physio_logs
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "physio_logs_insert_own" on public.physio_logs;
create policy "physio_logs_insert_own" on public.physio_logs
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.physio_exercises e
      where e.id = exercise_id and e.user_id = auth.uid()
    )
  );

drop policy if exists "physio_logs_update_own" on public.physio_logs;
create policy "physio_logs_update_own" on public.physio_logs
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "physio_logs_delete_own" on public.physio_logs;
create policy "physio_logs_delete_own" on public.physio_logs
  for delete to authenticated using (auth.uid() = user_id);

-- appointments
drop policy if exists "physio_appointments_all_own" on public.physio_appointments;
create policy "physio_appointments_all_own" on public.physio_appointments
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- therapist_notes
drop policy if exists "physio_therapist_notes_all_own" on public.physio_therapist_notes;
create policy "physio_therapist_notes_all_own" on public.physio_therapist_notes
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 7b. Table privileges.
--     Supabase normally grants these to anon/authenticated automatically via
--     default privileges, but a project whose defaults have been changed would
--     give "permission denied for table exercises" even with the policies
--     above in place. Granting explicitly makes this file self-sufficient.
--     RLS still decides which *rows* each user can touch.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.physio_exercises,
  public.physio_logs,
  public.physio_appointments,
  public.physio_therapist_notes
to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Tell PostgREST about the new tables and functions straight away, instead
--     of waiting for it to notice. Without this, the app can briefly get
--     "Could not find the table in the schema cache".
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 9. Push notifications. One row per device that opted in; the reminder
--     Edge Function reads these. `timezone` lets one cron job serve every
--     zone, and the two "last sent" stamps keep the daily and weekly nudges
--     from firing twice in a local day.
-- ---------------------------------------------------------------------------
create table if not exists public.physio_push_subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  endpoint            text not null unique,
  p256dh              text not null,
  auth                text not null,
  timezone            text not null default 'America/Toronto',
  user_agent          text,
  created_at          timestamptz not null default now(),
  last_sent_at        timestamptz,
  last_weekly_sent_at timestamptz,
  failure_count       smallint not null default 0
);

alter table public.physio_push_subscriptions
  add column if not exists last_weekly_sent_at timestamptz;

create index if not exists physio_push_subscriptions_user_idx
  on public.physio_push_subscriptions (user_id);

alter table public.physio_push_subscriptions enable row level security;

drop policy if exists "physio_push_all_own" on public.physio_push_subscriptions;
create policy "physio_push_all_own" on public.physio_push_subscriptions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.physio_push_subscriptions to authenticated;

-- Server-only config (VAPID private key, cron secret, reminder times). No
-- policies and no grants: unreachable over the API, readable only by the
-- service role, which is what the Edge Function runs as.
create table if not exists public.physio_server_config (
  key   text primary key,
  value text not null
);
alter table public.physio_server_config enable row level security;
revoke all on public.physio_server_config from anon, authenticated;

-- The browser needs the VAPID public key; it is not a secret, but it lives in
-- a table the client cannot read.
create or replace function public.physio_vapid_public_key()
returns text language sql security definer set search_path = public stable as $$
  select value from public.physio_server_config where key = 'vapid_public_key';
$$;
revoke all on function public.physio_vapid_public_key() from public, anon;
grant execute on function public.physio_vapid_public_key() to authenticated;

insert into public.physio_server_config (key, value)
select * from (values
  ('reminder_hour', '19'),         -- daily nudge, local time
  ('weekly_reminder_dow', '5'),    -- 1 = Monday ... 5 = Friday
  ('weekly_reminder_hour', '18')   -- weekly summary, local time
) as v(key, value)
where not exists (
  select 1 from public.physio_server_config c where c.key = v.key
);

notify pgrst, 'reload schema';
