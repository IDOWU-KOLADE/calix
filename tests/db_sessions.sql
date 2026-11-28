\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
-- session 1: Mon 12-07 Push, completed, detailed. First-ever performance => no PR
select 'S1', public.save_workout_session('{"client_id":"11111111-1111-1111-1111-111111111111","name":"Push","workout_id":null,"scheduled_date":"2026-12-07","local_date":"2026-12-07","started_at":"2026-12-07T08:00:00Z","ended_at":"2026-12-07T08:40:00Z","active_seconds":2400,"status":"completed","notes":"felt good","exercises":[
 {"position":0,"name":"Push-ups","type":"reps","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":15,"actual":15,"completed":true,"edited":false},{"n":2,"target":15,"actual":14,"completed":true,"edited":false},{"n":3,"target":12,"actual":12,"completed":true,"edited":true}]},
 {"position":1,"name":"Plank","type":"hold_time","status":"completed","rest":60,"notes":"","sets":[{"n":1,"target":45,"actual":50,"completed":true,"edited":false},{"n":2,"target":45,"actual":47,"completed":true,"edited":false}]}]}'::jsonb);
-- replay the exact same payload (offline retry): must not duplicate
select 'S1 replay', public.save_workout_session('{"client_id":"11111111-1111-1111-1111-111111111111","name":"Push","scheduled_date":"2026-12-07","started_at":"2026-12-07T08:00:00Z","ended_at":"2026-12-07T08:40:00Z","active_seconds":2400,"status":"completed","exercises":[]}'::jsonb);
select 'sessions:', count(*), 'exercises:', (select count(*) from session_exercises), 'sets:', (select count(*) from session_sets) from workout_sessions;
select 'sched status Mon:', status from scheduled_sessions where session_date='2026-12-07';
-- session 2: unscheduled on a rest day, quick mode (null actuals), no PR possible; cancelled-with-partial data
select 'S2', public.save_workout_session('{"client_id":"22222222-2222-2222-2222-222222222222","name":"Push","scheduled_date":null,"local_date":"2026-12-09","started_at":"2026-12-09T08:00:00Z","ended_at":"2026-12-09T08:10:00Z","active_seconds":600,"status":"cancelled","exercises":[
 {"position":0,"name":"push-ups","type":"reps","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":15,"actual":null,"completed":true,"edited":false}]},
 {"position":1,"name":"Plank","type":"hold_time","status":"incomplete","rest":60,"notes":"","sets":[{"n":1,"target":45,"actual":null,"completed":false,"edited":false}]}]}'::jsonb);
select 'sched rows after unscheduled:', count(*) from scheduled_sessions;
-- session 3: beats push-ups (14 -> 17, name case differs) and hold; a different measurement type with same name must NOT compare
select 'S3', public.save_workout_session('{"client_id":"33333333-3333-3333-3333-333333333333","name":"Push","scheduled_date":null,"local_date":"2026-12-10","started_at":"2026-12-10T08:00:00Z","ended_at":"2026-12-10T08:30:00Z","active_seconds":1800,"status":"partial","exercises":[
 {"position":0,"name":"PUSH-UPS","type":"reps","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":15,"actual":17,"completed":true,"edited":false}]},
 {"position":1,"name":"Plank","type":"hold_time","status":"completed","rest":60,"notes":"","sets":[{"n":1,"target":45,"actual":40,"completed":true,"edited":false}]},
 {"position":2,"name":"Push-ups","type":"attempts","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":3,"actual":9,"completed":true,"edited":false}]}]}'::jsonb);
select 'records:', subject_name, measurement_type, value from personal_records order by value;
select 'prior:', public.exercise_prior('[{"name":"push-ups","mtype":"reps"},{"name":"Plank","mtype":"hold_time"},{"name":"Squats","mtype":"reps"},{"name":"Push-ups","mtype":"distance"}]'::jsonb);
-- later Mon status must remain completed even though a partial exists on another date (no downgrade)
select 'sched statuses:', session_date, status from scheduled_sessions order by session_date;
-- RLS: user B sees nothing of A
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
select 'B sees sessions/sets/records/sched:', (select count(*) from workout_sessions),(select count(*) from session_sets),(select count(*) from personal_records),(select count(*) from scheduled_sessions);
select 'B prior (must be empty prev):', public.exercise_prior('[{"name":"push-ups","mtype":"reps"}]'::jsonb);
-- anon cannot execute
reset role; set role anon;
do $$ begin perform public.save_workout_session('{}'::jsonb); exception when insufficient_privilege then raise notice 'anon blocked: ok'; end $$;
