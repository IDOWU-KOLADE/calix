-- Tests for migration 009 (reminders + account deletion). Same harness as db_phase7.sql (db_stub.sql, then migrations 001..009, stdin to psql).
-- The stub must also define role service_role. NOT RUN by the author (no PostgreSQL available): run it before trusting 009 beyond reading.
\set ON_ERROR_STOP off
create role service_role nologin; grant usage on schema public to service_role;
-- two users
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2');
insert into public.profiles (id, timezone) values ('00000000-0000-0000-0000-0000000000a1', 'Africa/Lagos'), ('00000000-0000-0000-0000-0000000000b2', 'UTC') on conflict (id) do update set timezone = excluded.timezone;
-- user A: physique workout "Push" on Wednesday (weekday 2), reminders on, one subscription
insert into public.workouts (id, user_id, name) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Push');
insert into public.weekly_plan (user_id, weekday, workout_id) values ('00000000-0000-0000-0000-0000000000a1', 2, '10000000-0000-0000-0000-000000000001');
insert into public.notification_settings (user_id, system, settings) values ('00000000-0000-0000-0000-0000000000a1', 'physique', '{"enabled":true,"daily":{"on":true,"time":"08:00"},"upcoming":{"on":true,"time":"20:00"},"max_per_day":3}');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.example/a', 'k', 'a');
-- user B has settings but NO subscription: must never be returned
insert into public.notification_settings (user_id, system, settings) values ('00000000-0000-0000-0000-0000000000b2', 'physique', '{"enabled":true,"daily":{"on":true,"time":"00:00"}}');

-- 2026-12-09 is a Wednesday. 08:30 Lagos (UTC+1) = 07:30 UTC.
select 'T1 daily due at 08:30 local (expect 1 item, kind daily, Push)' as test, jsonb_array_length(public.push_due('2026-12-09 07:30+00')) as n, public.push_due('2026-12-09 07:30+00') is not null as ok;
select 'T2 same minute again: NOTHING (duplicate prevented)' as test, jsonb_array_length(public.push_due('2026-12-09 07:35+00')) as n;
select 'T3 before the chosen time: nothing for a new day' as test, jsonb_array_length(public.push_due('2026-12-16 06:30+00')) as n;      -- 07:30 local, before 08:00
select 'T4 three hours late: nothing (reminder expired)' as test, jsonb_array_length(public.push_due('2026-12-23 10:30+00')) as n;     -- 11:30 local
select 'T5 evening before (upcoming): Tuesday 20:30 local = 19:30 UTC, expect 1' as test, jsonb_array_length(public.push_due('2026-12-08 19:30+00')) as n;
select 'T6 user B (no subscription) never returned' as test, count(*) filter (where e->>'user_id' like '%b2') as should_be_0 from jsonb_array_elements(public.push_due('2026-12-09 00:30+00')) e;
select 'T7 log rows written' as test, count(*) from public.notification_log;
-- schedule follows a one-time move: override rest on Wed 2026-12-30 and the session on Thu -> daily on Wed must NOT fire; Thursday must
insert into public.schedule_overrides (user_id, system, session_date, kind) values ('00000000-0000-0000-0000-0000000000a1', 'physique', '2026-12-30', 'rest');
select 'T8 moved away: no daily on the old day (expect 0)' as test, jsonb_array_length(public.push_due('2026-12-30 07:30+00')) as n;
-- completed session today: no daily
-- permissions
set role authenticated; set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select 'T9 authenticated cannot call push_due (expect permission denied)' as test; select public.push_due();
select 'T10 authenticated cannot call push_drop_subscriptions (expect permission denied)' as test; select public.push_drop_subscriptions(array['x']);
select 'T11 user cannot insert into notification_log (expect permission denied)' as test; insert into public.notification_log (system, kind, dedupe_key, local_day) values ('physique','daily','x', current_date);
select 'T12 user sees only own log rows' as test, count(*) from public.notification_log;
reset role;
set role anon; select 'T13 anon cannot delete account (expect permission denied)' as test; select public.delete_my_account('DELETE'); reset role;
set role authenticated; set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select 'T14 wrong confirmation is refused (expect error 22023)' as test; select public.delete_my_account('delete');
select 'T15 delete own account (expect ok)' as test; select public.delete_my_account('DELETE');
reset role;
select 'T16 user B gone, user A untouched' as test, (select count(*) from auth.users where id like '%b2') as b_rows, (select count(*) from auth.users where id::text like '%a1') as a_rows, (select count(*) from public.notification_settings where user_id::text like '%b2') as b_settings;
