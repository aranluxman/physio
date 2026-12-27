\set ON_ERROR_STOP on
\pset pager off
-- Run after 00_supabase_stub.sql, schema.sql and every migration (twice each,
-- to prove they are safe to re-run). See supabase/tests/run.sh.
-- Any failed check raises, which stops psql with a non-zero exit.

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'one@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'two@example.com');

create schema t;
create function t.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', what; end if;
  raise notice 'PASS: %', what;
end $$;
-- Runs `stmt` and passes only if it fails with `state`.
create function t.refused(stmt text, state text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate = state then raise notice 'PASS: %', what; return; end if;
    raise exception 'FAIL: % (got % %)', what, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % (it was accepted)', what;
end $$;
grant usage on schema t to public;

-- ------------------------------------------------------------- user 1's data
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

insert into public.physio_exercises (id, user_id, name, kind, frequency, days_of_week, reminder_times)
values ('aaaaaaaa-0000-0000-0000-000000000001', auth.uid(), 'Bridge', 'workout', 'daily', '{1,3,5}', '{07:30}');
insert into public.physio_logs (user_id, exercise_id, completed_on, pain_level)
values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001', current_date, 2);
insert into public.physio_skips (user_id, exercise_id, skipped_on)
values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001', current_date);
insert into public.physio_profiles (user_id, sex, age_band, goals) values (auth.uid(), 'male', '13_17', '{sport}');
insert into public.physio_chat_messages (user_id, role, body) values (auth.uid(), 'user', 'hi');
insert into public.physio_therapist_notes (user_id, body) values (auth.uid(), 'Go easy on stairs.');
insert into public.physio_appointments (user_id, scheduled_at) values (auth.uid(), now());

select t.expect((select count(*) from public.physio_exercises) = 1, 'user 1 sees their own routine');
select t.refused($$insert into public.physio_logs (user_id, exercise_id, completed_on) values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001', current_date)$$, '23505', 'the same session cannot be logged twice');
select t.refused($$insert into public.physio_logs (user_id, exercise_id, completed_on, session_index, pain_level) values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001', current_date, 1, 42)$$, '23514', 'pain above 10 is refused');
select t.refused($$insert into public.physio_exercises (user_id, name, frequency) values (auth.uid(), 'Bridge', 'daily')$$, '23505', 'two live routines cannot share a name');
select t.refused($$update public.physio_exercises set days_of_week = '{0,8}'$$, '23514', 'weekdays outside 1-7 are refused');
select t.refused($$update public.physio_exercises set kind = 'surgery'$$, '23514', 'an unknown kind is refused');

-- Deleting is a soft delete: the name frees up and the history survives.
update public.physio_exercises set archived_at = now();
insert into public.physio_exercises (user_id, name, frequency) values (auth.uid(), 'Bridge', 'daily');
select t.expect((select count(*) from public.physio_logs) = 1, 'a deleted routine keeps its history');

-- ------------------------------------------------------ user 2 sees none of it
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t.expect((select count(*) from public.physio_exercises) = 0, 'user 2 cannot see routines');
select t.expect((select count(*) from public.physio_logs) = 0, 'user 2 cannot see logs');
select t.expect((select count(*) from public.physio_skips) = 0, 'user 2 cannot see skips');
select t.expect((select count(*) from public.physio_profiles) = 0, 'user 2 cannot see profiles');
select t.expect((select count(*) from public.physio_chat_messages) = 0, 'user 2 cannot see chats');
select t.expect((select count(*) from public.physio_therapist_notes) = 0, 'user 2 cannot see notes');
select t.expect((select count(*) from public.physio_appointments) = 0, 'user 2 cannot see appointments');
select t.refused($$insert into public.physio_profiles (user_id) values ('11111111-1111-1111-1111-111111111111')$$, '42501', 'user 2 cannot write a profile for user 1');
select t.refused($$insert into public.physio_skips (user_id, exercise_id, skipped_on) values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001', '2026-01-01')$$, '42501', 'user 2 cannot skip user 1''s routine');
select t.refused($$insert into public.physio_logs (user_id, exercise_id, completed_on) values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001', '2026-01-01')$$, '42501', 'user 2 cannot log against user 1''s routine');

insert into public.physio_exercises (id, user_id, name, frequency) values ('bbbbbbbb-0000-0000-0000-000000000001', auth.uid(), 'Bridge', 'daily');
insert into public.physio_logs (user_id, exercise_id, completed_on) values (auth.uid(), 'bbbbbbbb-0000-0000-0000-000000000001', current_date);
select t.refused($$update public.physio_logs set exercise_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '42501', 'a log cannot be moved onto someone else''s routine');

-- ----------------------------------------------------- server-only is off limits
select t.refused('select * from public.physio_ai_usage', '42501', 'people cannot read the AI counter');
select t.refused($$insert into public.physio_ai_usage values (auth.uid(), current_date, -999)$$, '42501', 'people cannot reset the AI counter');
select t.refused('select public.physio_ai_take(auth.uid())', '42501', 'people cannot call physio_ai_take');
select t.refused('select * from public.physio_reminder_log', '42501', 'people cannot read the reminder log');
select t.refused('select * from public.physio_server_config', '42501', 'people cannot read server config');

-- --------------------------------------------------------- one phone, two people
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.physio_save_push_subscription('https://push.example/abc', 'k', 'a', 'America/Toronto', 'ua');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.physio_save_push_subscription('https://push.example/abc', 'k2', 'a2', 'Europe/Paris', 'ua');
select public.physio_save_push_subscription('https://push.example/abc', 'k2', 'a2', 'Europe/Paris', 'ua');
select t.expect((select count(*) from public.physio_push_subscriptions) = 1, 'a shared phone follows whoever is signed in');
select t.refused($$select public.physio_save_push_subscription('http://nope', 'k', 'a', '', '')$$, 'P0001', 'a non-https push address is refused');
reset role;
select t.expect((select count(*) from public.physio_push_subscriptions) = 1, 'the first person no longer gets reminders on it');

-- ------------------------------------------------------------------- AI limits
set role service_role;
do $$
declare i int; left_over int;
begin
  for i in 1..20 loop left_over := public.physio_ai_take('11111111-1111-1111-1111-111111111111'); end loop;
  perform t.expect(left_over = 0, 'the 20th AI use is the last');
  perform t.expect(public.physio_ai_take('11111111-1111-1111-1111-111111111111') = -1, 'the 21st is refused');
  perform t.expect(public.physio_ai_take('22222222-2222-2222-2222-222222222222') = 19, 'someone else is unaffected');
end $$;
reset role;
update public.physio_server_config set value = '21' where key = 'ai_global_daily_limit';
select t.expect(public.physio_ai_take('22222222-2222-2222-2222-222222222222') = -2, 'the app-wide cap holds');

-- -------------------------------------------------------------- delete my account
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t.expect(public.physio_delete_my_account() = false, 'on a shared project the login is kept');
reset role;
select t.expect(
  (select count(*) from public.physio_exercises where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from public.physio_logs where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from public.physio_profiles where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from public.physio_chat_messages where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from public.physio_therapist_notes where user_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*) from public.physio_appointments where user_id = '11111111-1111-1111-1111-111111111111') = 0,
  'every row of the deleted person is gone');
select t.expect((select count(*) from public.physio_exercises) = 1, 'the other person''s data is untouched');

insert into public.physio_server_config values ('dedicated_project', 'true');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t.expect(public.physio_delete_my_account(), 'on a dedicated project the login goes too');
reset role;
select t.expect((select count(*) from auth.users) = 1, 'only that login was removed');

-- ------------------------------------------------------------------------- anon
set role anon;
select t.expect((select count(*) from public.physio_exercises) = 0, 'signed-out visitors see no routines');
select t.refused('select * from public.physio_profiles', '42501', 'signed-out visitors cannot touch profiles');
select t.refused('select public.physio_delete_my_account()', '42501', 'signed-out visitors cannot delete anything');
reset role;
\echo 'ALL DATABASE CHECKS PASSED'
