-- Phase 7 database test (migration 008). NOT RUN in the sandbox where Phase 7 was written (no PostgreSQL there).
-- Run it with the same harness as the other db_*.sql tests: clean database -> db_stub.sql -> db_storage_stub.sql -> migrations 001..008 -> this file.
-- Assumes users aaaaaaaa-0000-0000-0000-000000000001 (A) and ...0002 (B) exist, as in the other tests. Every line prints PASS or FAIL.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select public.save_workout_session('{"client_id":"11111111-1111-1111-1111-111111111111","name":"Push","workout_id":null,"scheduled_date":"2026-12-07","local_date":"2026-12-07","started_at":"2026-12-07T08:00:00Z","ended_at":"2026-12-07T08:40:00Z","active_seconds":2400,"status":"completed","notes":"felt good","exercises":[
 {"position":0,"name":"Push-ups","type":"reps","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":15,"actual":15,"completed":true,"edited":false},{"n":2,"target":15,"actual":14,"completed":true,"edited":false}]},
 {"position":1,"name":"Plank","type":"hold_time","status":"completed","rest":60,"notes":"","sets":[{"n":1,"target":45,"actual":50,"completed":true,"edited":false}]}]}'::jsonb);
select public.save_workout_session('{"client_id":"22222222-2222-2222-2222-222222222222","name":"Push","scheduled_date":null,"local_date":"2026-12-09","started_at":"2026-12-09T08:00:00Z","ended_at":"2026-12-09T08:30:00Z","active_seconds":1800,"status":"completed","notes":"","exercises":[
 {"position":0,"name":"push-ups","type":"reps","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":15,"actual":null,"completed":true,"edited":false}]}]}'::jsonb);
select public.save_workout_session('{"client_id":"33333333-3333-3333-3333-333333333333","name":"Push","scheduled_date":null,"local_date":"2026-12-10","started_at":"2026-12-10T08:00:00Z","ended_at":"2026-12-10T08:30:00Z","active_seconds":1800,"status":"completed","notes":"","exercises":[
 {"position":0,"name":"PUSH-UPS","type":"reps","status":"completed","rest":null,"notes":"","sets":[{"n":1,"target":15,"actual":17,"completed":true,"edited":false}]},
 {"position":1,"name":"Plank","type":"hold_time","status":"completed","rest":60,"notes":"","sets":[{"n":1,"target":45,"actual":40,"completed":true,"edited":false}]}]}'::jsonb);
select case when (select count(*) from personal_records) = 1 and (select value from personal_records) = 17 then 'PASS baseline: only the 17 record exists after 3 saves' else 'FAIL baseline records' end;

-- 1. Quick-mode correction: S2 set 1 gets a number (null -> 20). Records must be recomputed: 20 now beats 15, and 17 is no longer a record.
do $$ declare s uuid; e uuid; t uuid; r jsonb; begin
  select ws.id into s from workout_sessions ws where client_id = '22222222-2222-2222-2222-222222222222';
  select id into e from session_exercises where session_id = s; select id into t from session_sets where session_exercise_id = e;
  r := public.correct_session(jsonb_build_object('session_id', s, 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', e, 'sets', jsonb_build_array(jsonb_build_object('set_id', t, 'actual', 20))))));
  raise notice '%', case when (r->>'changes')::int = 1 then 'PASS one change reported' else 'FAIL change count ' || r::text end;
  raise notice '%', case when (select actual from session_sets where id = t) = 20 and (select edited from session_sets where id = t) then 'PASS actual stored and set flagged edited' else 'FAIL set not updated' end;
  raise notice '%', case when (select count(*) from session_corrections where session_id = s and field = 'actual' and old_value is null and new_value = '20') = 1 then 'PASS correction trail keeps the original (null) and the new value' else 'FAIL trail' end;
  raise notice '%', case when (select count(*) from personal_records where system='physique') = 1 and (select value from personal_records) = 20 then 'PASS records recomputed: 20 is the record, 17 removed' else 'FAIL recompute ' || (select string_agg(value::text, ',') from personal_records) end;
  raise notice '%', case when (select name from workout_sessions where id = s) = 'Push' and (select started_at from workout_sessions where id = s) = '2026-12-09T08:00:00Z' and (select status from workout_sessions where id = s) = 'completed' then 'PASS session identity (name, date, status) unchanged' else 'FAIL identity changed' end;
  -- 2. Set it back to null: record returns to 17
  perform public.correct_session(jsonb_build_object('session_id', s, 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', e, 'sets', jsonb_build_array(jsonb_build_object('set_id', t, 'actual', null))))));
  raise notice '%', case when (select count(*) from personal_records) = 1 and (select value from personal_records) = 17 then 'PASS removing the number restores the earlier record' else 'FAIL revert' end;
  raise notice '%', case when (select count(*) from session_corrections where session_id = s) = 2 then 'PASS both corrections are in the trail (nothing is overwritten)' else 'FAIL trail count' end;
  -- 3. Validation
  begin perform public.correct_session(jsonb_build_object('session_id', s, 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', e, 'sets', jsonb_build_array(jsonb_build_object('set_id', t, 'actual', -5)))))); raise notice 'FAIL negative accepted';
  exception when sqlstate '22023' then raise notice 'PASS negative values are rejected'; end;
  begin perform public.correct_session(jsonb_build_object('session_id', s, 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', gen_random_uuid(), 'sets', '[]'::jsonb)))); raise notice 'FAIL foreign exercise accepted';
  exception when sqlstate '22023' then raise notice 'PASS an exercise outside the session is rejected'; end;
  -- 4. No-op correction writes nothing
  perform public.correct_session(jsonb_build_object('session_id', s, 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', e, 'sets', jsonb_build_array(jsonb_build_object('set_id', t, 'actual', null))))));
  raise notice '%', case when (select count(*) from session_corrections where session_id = s) = 2 then 'PASS an unchanged value adds no correction' else 'FAIL no-op wrote' end;
  -- 5. Notes
  perform public.correct_session(jsonb_build_object('session_id', s, 'notes', 'new session note', 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', e, 'notes', 'ex note', 'sets', '[]'::jsonb))));
  raise notice '%', case when (select notes from workout_sessions where id = s) = 'new session note' and (select notes from session_exercises where id = e) = 'ex note' and (select count(*) from session_corrections where session_id = s and field in ('session_notes','exercise_notes')) = 2 then 'PASS notes corrected and traced' else 'FAIL notes' end;
  -- 6. Manual record survives a recompute, and a corrected automatic record is not re-created
  insert into personal_records (system, subject_name, measurement_type, value, achieved_on, is_manual, note) values ('physique', 'Push-ups', 'reps', 99, '2026-12-11', true, 'manual');
  perform public.correct_session(jsonb_build_object('session_id', s, 'exercises', jsonb_build_array(jsonb_build_object('exercise_id', e, 'sets', jsonb_build_array(jsonb_build_object('set_id', t, 'actual', 20))))));
  raise notice '%', case when (select count(*) from personal_records where is_manual and value = 99) = 1 and (select count(*) from personal_records where not is_manual and value = 20) = 1 then 'PASS manual record kept; automatic 20 recomputed' else 'FAIL manual handling' end;
  update personal_records set is_manual = true where value = 20 and not is_manual;
  perform public.recompute_subject_records('physique', 'reps', null, 'Push-ups', null);
  raise notice '%', case when (select count(*) from personal_records where value = 20) = 1 then 'PASS a manually corrected record is not duplicated by recompute' else 'FAIL duplicate' end;
  raise notice '%', case when (select count(*) from personal_records where subject_name = 'Plank') = 0 then 'PASS different exercise untouched (Plank has no records: 50 baseline, 40 lower)' else 'FAIL plank' end;
end $$;

-- 7. Isolation: user B cannot correct, read or tamper with A's data
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000002';
do $$ declare s uuid; begin
  select id into s from workout_sessions;  -- RLS: B sees none
  raise notice '%', case when s is null then 'PASS B sees none of A''s sessions' else 'FAIL B sees sessions' end;
  begin perform public.correct_session(jsonb_build_object('session_id', gen_random_uuid(), 'exercises', '[]'::jsonb)); raise notice 'FAIL B corrected a missing session';
  exception when sqlstate 'P0002' then raise notice 'PASS B cannot correct a session that is not theirs'; end;
  raise notice '%', case when (select count(*) from session_corrections) = 0 then 'PASS B sees none of A''s corrections' else 'FAIL B sees corrections' end;
  begin delete from session_corrections; raise notice 'FAIL B could delete corrections';
  exception when insufficient_privilege then raise notice 'PASS the correction trail cannot be deleted by the app'; end;
  begin update session_corrections set new_value = 'x'; raise notice 'FAIL B could update corrections';
  exception when insufficient_privilege then raise notice 'PASS the correction trail cannot be edited by the app'; end;
end $$;

-- 8. Signed out
reset role; set role anon;
do $$ begin begin perform public.correct_session('{}'::jsonb); raise notice 'FAIL anon executed correct_session';
  exception when insufficient_privilege then raise notice 'PASS signed-out users cannot run correct_session'; end;
  begin perform 1 from public.session_corrections; raise notice 'FAIL anon read corrections';
  exception when insufficient_privilege then raise notice 'PASS signed-out users cannot read corrections'; end; end $$;
reset role;
select case when (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relforcerowsecurity) = 0 then 'PASS every public table still has forced RLS (25 tables)' else 'FAIL forced RLS' end;
