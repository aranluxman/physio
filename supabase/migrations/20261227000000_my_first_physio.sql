-- ============================================================================
--  My First Physio — turns the single-user hip tracker into a product.
--
--  Run after supabase/schema.sql. Additive and safe to re-run: no existing
--  exercise, log, note or appointment is changed or removed.
--
--  Deploy order matters: run this BEFORE the new web app goes live, because
--  the app reads the tables and columns created here.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Exercises: kind, chosen days, reminders, pause and soft delete
-- ---------------------------------------------------------------------------
do $$
begin
  -- Guess a kind for rows that already exist, once. Guarding on the column
  -- keeps a re-run from overwriting what people have since chosen.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'physio_exercises' and column_name = 'kind'
  ) then
    alter table public.physio_exercises add column kind text not null default 'workout';
    update public.physio_exercises set kind = case
      when category ilike '%stretch%' or category ilike '%mobility%' then 'stretch'
      when category ilike '%warm%' or category ilike '%cardio%' then 'activity'
      else 'workout'
    end;
  end if;
end
$$;

alter table public.physio_exercises
  -- ISO weekdays, 1 = Monday … 7 = Sunday. Null means every day.
  add column if not exists days_of_week   smallint[],
  -- Local wall-clock times. Which zone they mean is stored per device.
  add column if not exists reminder_times time[] not null default '{}',
  -- Set while is_active is false, so days before the pause still count.
  add column if not exists paused_on      date,
  -- "Deleted" from the list. The row stays so the history keeps its name.
  add column if not exists archived_at    timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'physio_exercises_kind_ck') then
    alter table public.physio_exercises add constraint physio_exercises_kind_ck
      check (kind in ('workout', 'stretch', 'activity'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'physio_exercises_days_ck') then
    alter table public.physio_exercises add constraint physio_exercises_days_ck
      check (days_of_week is null or (
        cardinality(days_of_week) between 1 and 7
        and days_of_week <@ array[1,2,3,4,5,6,7]::smallint[]
      ));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'physio_exercises_reminders_ck') then
    alter table public.physio_exercises add constraint physio_exercises_reminders_ck
      check (cardinality(reminder_times) <= 6);
  end if;
end
$$;

-- A deleted "Bridge" must not block adding a new "Bridge", so the name only
-- has to be unique among routines that are still on the list.
alter table public.physio_exercises drop constraint if exists physio_exercises_user_name_uk;
create unique index if not exists physio_exercises_live_name_uk
  on public.physio_exercises (user_id, name) where archived_at is null;

-- ---------------------------------------------------------------------------
-- 2. Skips — "I don't have to do this today"
--    A row per day rather than a flag, so an excused day stays excused in the
--    history and never breaks a streak.
-- ---------------------------------------------------------------------------
create table if not exists public.physio_skips (
  user_id     uuid not null references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.physio_exercises (id) on delete cascade,
  skipped_on  date not null,
  created_at  timestamptz not null default now(),
  primary key (exercise_id, skipped_on)
);
create index if not exists physio_skips_user_date_idx on public.physio_skips (user_id, skipped_on desc);

-- ---------------------------------------------------------------------------
-- 3. Profiles — the onboarding answers
-- ---------------------------------------------------------------------------
create table if not exists public.physio_profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  sex            text check (sex in ('male', 'female', 'unspecified')),
  -- Only the band is kept. The exact age is checked in the app and dropped.
  age_band       text check (age_band in ('13_17', '18_plus')),
  injured_areas  text[] not null default '{}' check (cardinality(injured_areas) <= 20),
  injury_detail  text check (char_length(injury_detail) <= 1000),
  goals          text[] not null default '{}' check (cardinality(goals) <= 20),
  purpose        text check (char_length(purpose) <= 300),
  physio_name    text check (char_length(physio_name) <= 120),
  physio_email   text check (char_length(physio_email) <= 254),
  -- One nudge a day if something is still owed. Null turns it off.
  daily_reminder time default '19:00',
  -- Set when the person agrees to their text and photos going to the AI.
  ai_consent_at  timestamptz,
  onboarded_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

drop trigger if exists physio_profiles_set_updated_at on public.physio_profiles;
create trigger physio_profiles_set_updated_at
  before update on public.physio_profiles
  for each row execute function public.physio_set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Coach chat
-- ---------------------------------------------------------------------------
create table if not exists public.physio_chat_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  body       text not null check (char_length(body) between 1 and 12000),
  created_at timestamptz not null default now()
);
create index if not exists physio_chat_messages_user_idx
  on public.physio_chat_messages (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. Row level security: every row is private to its owner
-- ---------------------------------------------------------------------------
alter table public.physio_skips         enable row level security;
alter table public.physio_profiles      enable row level security;
alter table public.physio_chat_messages enable row level security;

drop policy if exists "physio_skips_all_own" on public.physio_skips;
create policy "physio_skips_all_own" on public.physio_skips
  for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.physio_exercises e
      where e.id = exercise_id and e.user_id = auth.uid()
    )
  );

drop policy if exists "physio_profiles_all_own" on public.physio_profiles;
create policy "physio_profiles_all_own" on public.physio_profiles
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "physio_chat_messages_all_own" on public.physio_chat_messages;
create policy "physio_chat_messages_all_own" on public.physio_chat_messages
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- The original update policy let a log be pointed at someone else's exercise.
drop policy if exists "physio_logs_update_own" on public.physio_logs;
create policy "physio_logs_update_own" on public.physio_logs
  for update to authenticated using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.physio_exercises e
      where e.id = exercise_id and e.user_id = auth.uid()
    )
  );

grant select, insert, update, delete on
  public.physio_skips, public.physio_profiles, public.physio_chat_messages
to authenticated;
revoke all on public.physio_skips, public.physio_profiles, public.physio_chat_messages from anon;

-- ---------------------------------------------------------------------------
-- 6. AI allowance. Sign-up is open to anyone and every AI call costs money, so
--    there is a cap per person and a cap across everyone. Server-only: no
--    policies, no grants, so nobody can reset their own counter.
-- ---------------------------------------------------------------------------
create table if not exists public.physio_ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  used_on date not null,
  uses    integer not null default 0,
  primary key (user_id, used_on)
);
create index if not exists physio_ai_usage_day_idx on public.physio_ai_usage (used_on);
alter table public.physio_ai_usage enable row level security;
revoke all on public.physio_ai_usage from anon, authenticated;

insert into public.physio_server_config (key, value)
select * from (values
  ('ai_daily_limit', '20'),         -- per person
  ('ai_global_daily_limit', '500')  -- everyone together
) as v(key, value)
where not exists (select 1 from public.physio_server_config c where c.key = v.key);

-- Spend one use. Returns how many are left, -1 when the person is out, or -2
-- when the whole app is out. A refused call is not counted.
create or replace function public.physio_ai_take(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day    date := (now() at time zone 'utc')::date;
  v_mine   integer := coalesce((select value::integer from physio_server_config where key = 'ai_daily_limit'), 20);
  v_all    integer := coalesce((select value::integer from physio_server_config where key = 'ai_global_daily_limit'), 500);
  v_uses   integer;
begin
  -- One at a time per day, so two quick taps cannot both pass the last slot.
  perform pg_advisory_xact_lock(hashtext('physio_ai_' || v_day::text));

  if coalesce((select sum(uses) from physio_ai_usage where used_on = v_day), 0) >= v_all then
    return -2;
  end if;

  select uses into v_uses from physio_ai_usage where user_id = p_user_id and used_on = v_day;
  if coalesce(v_uses, 0) >= v_mine then
    return -1;
  end if;

  insert into physio_ai_usage (user_id, used_on, uses) values (p_user_id, v_day, 1)
  on conflict (user_id, used_on) do update set uses = physio_ai_usage.uses + 1
  returning uses into v_uses;
  return v_mine - v_uses;
end;
$$;
revoke all on function public.physio_ai_take(uuid) from public, anon, authenticated;
grant execute on function public.physio_ai_take(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Reminders
-- ---------------------------------------------------------------------------
-- What has been sent, so a reminder goes out once however often the job runs.
create table if not exists public.physio_reminder_log (
  user_id  uuid not null references auth.users (id) on delete cascade,
  sent_on  date not null,            -- the person's local day
  slot     text not null,            -- '07:30' or 'daily'
  sent_at  timestamptz not null default now(),
  primary key (user_id, sent_on, slot)
);
alter table public.physio_reminder_log enable row level security;
revoke all on public.physio_reminder_log from anon, authenticated;

-- Save this device's push address. A plain upsert fails when a second person
-- signs in on the same phone, because the address already belongs to the
-- first account and row level security hides that row.
create or replace function public.physio_save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_timezone text, p_user_agent text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign-in required';
  end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 2000 then
    raise exception 'invalid push endpoint';
  end if;

  delete from physio_push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into physio_push_subscriptions (user_id, endpoint, p256dh, auth, timezone, user_agent, failure_count)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth,
          coalesce(nullif(p_timezone, ''), 'America/Toronto'), left(p_user_agent, 300), 0)
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh, auth = excluded.auth, timezone = excluded.timezone,
    user_agent = excluded.user_agent, failure_count = 0;
end;
$$;
revoke all on function public.physio_save_push_subscription(text, text, text, text, text) from public, anon;
grant execute on function public.physio_save_push_subscription(text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Delete my account
--    Always wipes every physio row. The login itself is only removed when this
--    Supabase project belongs to the physio app alone: on a shared project it
--    may be the same login the person uses for another app, and deleting it
--    would take that app's data with it. For a dedicated project, run:
--      insert into physio_server_config values ('dedicated_project', 'true');
--    Returns true when the login was removed too.
-- ---------------------------------------------------------------------------
create or replace function public.physio_delete_my_account()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'sign-in required';
  end if;
  delete from physio_push_subscriptions where user_id = v_user;
  delete from physio_reminder_log       where user_id = v_user;
  delete from physio_chat_messages      where user_id = v_user;
  delete from physio_skips              where user_id = v_user;
  delete from physio_logs               where user_id = v_user;
  delete from physio_exercises          where user_id = v_user;
  delete from physio_therapist_notes    where user_id = v_user;
  delete from physio_appointments       where user_id = v_user;
  delete from physio_profiles           where user_id = v_user;
  -- physio_ai_usage stays on a shared project, or deleting and starting again
  -- would be a free refill. It holds a count and a date, nothing personal.

  if exists (select 1 from physio_server_config where key = 'dedicated_project' and value = 'true') then
    delete from auth.users where id = v_user;
    return true;
  end if;
  return false;
end;
$$;
revoke all on function public.physio_delete_my_account() from public, anon;
grant execute on function public.physio_delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Stop handing one person's rehab program to every new account
-- ---------------------------------------------------------------------------
drop function if exists public.physio_seed_my_regimen();
drop function if exists public.physio_seed_default_regimen(uuid);

notify pgrst, 'reload schema';
