-- Tests for migration 010 (workout blocks, combined sessions, immediate routine updates). Same harness as db_phase7/8 (db_stub.sql, migrations 001..010, SQL through stdin).
-- NOT RUN by the author (no PostgreSQL available). Each "T" line prints what it expects. Run before trusting 010 beyond reading.
\set ON_ERROR_STOP off
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2') on conflict do nothing;
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2') on conflict do nothing;
insert into public.workouts (id, user_id, name) values
 ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'LEG A'),
 ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a1', 'LEG B'),
 ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000a1', 'CORE A'),
 ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'OTHER USER BLOCK');
-- legacy week: Monday = LEG A (old single-workout column only)
insert into public.weekly_plan (user_id, weekday, workout_id) select '00000000-0000-0000-0000-0000000000a1', g, case when g = 0 then '10000000-0000-0000-0000-00000000000a'::uuid end from generate_series(0, 6) g;
-- 2026-12-14 is a Monday (weekday 0), 2026-12-15 Tuesday
set role authenticated; set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select 'T1 plan_blocks falls back to the old single workout (expect 1 element)' as test, cardinality(public.plan_blocks(auth.uid(), 0)) as n;
select 'T2 combined weekly structure saves: Mon LEG A+CORE A, Tue LEG B, rest elsewhere (expect ok)' as test;
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000a","10000000-0000-0000-0000-00000000000c"],["10000000-0000-0000-0000-00000000000b"],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T3 compose_name (expect LEG A + CORE A)' as test, public.compose_name(auth.uid(), public.plan_blocks(auth.uid(), 0));
select 'T4 old column follows the FIRST block (expect ...00a)' as test, workout_id from public.weekly_plan where weekday = 0;
select 'T5 unknown block id refused (expect error 22023)' as test; select public.save_weekly_structure('[["99999999-0000-0000-0000-000000000000"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T6 another user''s block refused (expect error 22023)' as test; select public.save_weekly_structure('[["20000000-0000-0000-0000-0000000000b1"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T7 same block twice in a day refused (expect error 22023)' as test; select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000a","10000000-0000-0000-0000-00000000000a"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T8 nothing changed by the failed saves (expect 2 blocks on Monday)' as test, cardinality(public.plan_blocks(auth.uid(), 0));

-- stale-session fix
select public.materialize_physique('2026-12-14');
select 'T9 today''s row created from the combination (expect LEG A + CORE A, 2 block ids)' as test, name, cardinality(block_ids) from public.scheduled_sessions where session_date = '2026-12-14';
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000b"],["10000000-0000-0000-0000-00000000000b"],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T10 UNSTARTED today row refreshed at once (expect LEG B)' as test, name, cardinality(block_ids) from public.scheduled_sessions where session_date = '2026-12-14';
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000a"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{"2026-12-14"}');
select 'T11 locked date (workout running on this device) is NOT refreshed (expect still LEG B)' as test, name from public.scheduled_sessions where session_date = '2026-12-14';
insert into public.active_sessions (user_id, system, state) values (auth.uid(), 'physique', '{"scheduledDate":"2026-12-14"}');
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000c"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T12 server-side active session freezes the row too (expect still LEG B)' as test, name from public.scheduled_sessions where session_date = '2026-12-14';
delete from public.active_sessions;
-- completed day is immutable
update public.scheduled_sessions set status = 'completed' where session_date = '2026-12-14';
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000a"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T13 COMPLETED row never rewritten (expect LEG B, completed)' as test, name, status from public.scheduled_sessions where session_date = '2026-12-14';
select 'T14 completed day still shows as completed in the week (expect row/completed)' as test, (public.schedule_slot('physique', '2026-12-14', '2026-12-14'))->>'kind' as kind, (public.schedule_slot('physique', '2026-12-14', '2026-12-14'))->>'status' as status;
-- rest day removes an unstarted row
update public.scheduled_sessions set status = 'scheduled' where session_date = '2026-12-14';
select public.save_weekly_structure('[[],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T15 today becomes rest: unstarted row removed (expect 0)' as test, count(*) from public.scheduled_sessions where session_date = '2026-12-14';
-- moved on purpose: untouched
insert into public.scheduled_sessions (user_id, system, session_date, workout_id, name, rescheduled_from, block_ids) values (auth.uid(), 'physique', '2026-12-14', '10000000-0000-0000-0000-00000000000b', 'LEG B', '2026-12-16', '{10000000-0000-0000-0000-00000000000b}');
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000a"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T16 a session you MOVED here on purpose is not overwritten (expect LEG B)' as test, name from public.scheduled_sessions where session_date = '2026-12-14';
-- deleting a block
delete from public.scheduled_sessions where session_date = '2026-12-14';
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000a","10000000-0000-0000-0000-00000000000c"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
delete from public.workouts where id = '10000000-0000-0000-0000-00000000000a';
select 'T17 deleting a block leaves the other (expect 1 block: CORE A; old column = ...00c)' as test, cardinality(public.plan_blocks(auth.uid(), 0)), (select workout_id from public.weekly_plan where weekday = 0);
-- sections in history
select 'T18 section stored as text on the exercise (expect LEG B + CORE A pieces)' as test;
select public.save_workout_session('{"client_id":"30000000-0000-0000-0000-000000000001","name":"LEG B + CORE A","status":"completed","system":"physique","started_at":"2026-12-14T08:00:00Z","ended_at":"2026-12-14T08:30:00Z","active_seconds":1800,"block_ids":["10000000-0000-0000-0000-00000000000b","10000000-0000-0000-0000-00000000000c"],"exercises":[{"position":0,"name":"Squats","type":"reps","status":"completed","section":"leg b","sets":[{"n":1,"target":10,"actual":10,"completed":true}]},{"position":1,"name":"Plank","type":"hold_time","status":"completed","section":"CORE A","sets":[{"n":1,"target":30,"actual":30,"completed":true}]}]}'::jsonb);
select name, section from public.session_exercises order by position;

-- ---- future sessions (rows that exist for dates after today; normally future days are virtual) ----
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000c"],["10000000-0000-0000-0000-00000000000c"],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
delete from public.scheduled_sessions where session_date >= '2026-12-14';
insert into public.scheduled_sessions (user_id, system, session_date, workout_id, name) values
 (auth.uid(), 'physique', '2026-12-21', '10000000-0000-0000-0000-00000000000c', 'OLD NAME A'),   -- Monday, unstarted, stale
 (auth.uid(), 'physique', '2026-12-22', '10000000-0000-0000-0000-00000000000c', 'OLD NAME B');   -- Tuesday, will become rest
insert into public.scheduled_sessions (user_id, system, session_date, workout_id, name, rescheduled_from) values (auth.uid(), 'physique', '2026-12-28', '10000000-0000-0000-0000-00000000000c', 'MOVED ON PURPOSE', '2026-12-30');
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000b"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T24 future UNSTARTED stale row refreshed (expect LEG B)' as test, name from public.scheduled_sessions where session_date = '2026-12-21';
select 'T25 future row on a day that is now rest is removed (expect 0)' as test, count(*) from public.scheduled_sessions where session_date = '2026-12-22';
select 'T26 future row moved on purpose is untouched (expect MOVED ON PURPOSE)' as test, name from public.scheduled_sessions where session_date = '2026-12-28';
insert into public.scheduled_sessions (user_id, system, session_date, workout_id, name) values (auth.uid(), 'physique', '2026-12-29', '10000000-0000-0000-0000-00000000000c', 'HAS OVERRIDE');
insert into public.schedule_overrides (user_id, system, session_date, kind, workout_id, name) values (auth.uid(), 'physique', '2026-12-29', 'session', '10000000-0000-0000-0000-00000000000c', 'HAS OVERRIDE');
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000b"],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T27 future row with a one-time override is untouched (expect HAS OVERRIDE)' as test, name from public.scheduled_sessions where session_date = '2026-12-29';
select 'T28 a virtual future day (no row) follows the new structure at once (expect LEG B, kind template)' as test, public.schedule_slot('physique', '2027-01-04', '2026-12-14')->>'name' as name, public.schedule_slot('physique', '2027-01-04', '2026-12-14')->>'kind' as kind;
select 'T29 same answer from schedule_week as from the slot (Home and Schedule read this) (expect LEG B)' as test, (public.schedule_week('physique', '2027-01-04', '2026-12-14'))->0->>'name' as name;

-- other user cannot see or write
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select 'T19 other user sees no blocks of user A (expect 0)' as test, count(*) from public.weekly_plan_blocks;
select 'T20 other user cannot insert a block row pointing at user A''s workout (expect error)' as test;
insert into public.weekly_plan_blocks (weekday, position, workout_id) values (3, 1, '10000000-0000-0000-0000-00000000000b');
reset role; set role anon;
select 'T21 anon cannot call save_weekly_structure (expect permission denied)' as test; select public.save_weekly_structure('[[],[],[],[],[],[],[]]'::jsonb, '2026-12-14', '{}');
select 'T22 anon cannot read blocks (expect permission denied)' as test; select count(*) from public.weekly_plan_blocks;
reset role;
-- permanent swap carries blocks (A: Mon=CORE A, Tue=LEG B)
set role authenticated; set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select public.save_weekly_structure('[["10000000-0000-0000-0000-00000000000c"],["10000000-0000-0000-0000-00000000000b","10000000-0000-0000-0000-00000000000c"],[],[],[],[],[]]'::jsonb, '2026-12-13', '{}');
select 'T23 update-my-routine swap of two days swaps whole compositions (expect Mon = 2 blocks, Tue = 1 block)' as test;
select public.apply_schedule_changes('physique', '2026-12-13', '[{"date":"2026-12-14","kind":"session","ref":"10000000-0000-0000-0000-00000000000b","name":"LEG B + CORE A","blocks":["10000000-0000-0000-0000-00000000000b","10000000-0000-0000-0000-00000000000c"],"moved_from":null},{"date":"2026-12-15","kind":"session","ref":"10000000-0000-0000-0000-00000000000c","name":"CORE A","blocks":["10000000-0000-0000-0000-00000000000c"],"moved_from":null}]'::jsonb, true);
select cardinality(public.plan_blocks(auth.uid(), 0)) as mon_blocks, cardinality(public.plan_blocks(auth.uid(), 1)) as tue_blocks;
reset role;
