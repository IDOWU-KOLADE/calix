\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned
set role authenticated; set request.jwt.claim.sub='cccccccc-0000-0000-0000-000000000003';
select public.save_skill('{"id":"11000000-0000-0000-0000-000000000001","name":"Handstand","notes":"","current_stage_id":"22000000-0000-0000-0000-000000000001",
 "stages":[{"id":"22000000-0000-0000-0000-000000000001","name":"Wall","achieved_on":null},{"id":"22000000-0000-0000-0000-000000000002","name":"Freestanding","achieved_on":null}],
 "drills":[{"id":"33000000-0000-0000-0000-000000000001","name":"Wall hold","type":"hold_time","sets":3,"target":30,"rest":null,"notes":""},{"id":"33000000-0000-0000-0000-000000000002","name":"Kick-ups","type":"attempts","sets":3,"target":5,"rest":null,"notes":""}]}'::jsonb);
select public.save_skill_template('{"id":"44000000-0000-0000-0000-000000000001","name":"Handstand day","drills":["33000000-0000-0000-0000-000000000001","33000000-0000-0000-0000-000000000002"]}'::jsonb);
select public.save_skill_weekly_plan(('["44000000-0000-0000-0000-000000000001",null,null,null,null,null,null]')::jsonb);   -- Monday
select public.materialize_skill('2026-12-14');   -- a Monday
select 'skill rows:', session_date, name, status from scheduled_sessions where system='skill';
-- session 1 (Mon): first-ever, no record
select 'S1', public.save_workout_session('{"system":"skill","client_id":"51000000-0000-0000-0000-000000000001","name":"Handstand day","template_id":"44000000-0000-0000-0000-000000000001","scheduled_date":"2026-12-14","local_date":"2026-12-14","started_at":"2026-12-14T08:00:00Z","ended_at":"2026-12-14T08:20:00Z","active_seconds":1200,"status":"completed","exercises":[
 {"position":0,"name":"Wall hold","type":"hold_time","status":"completed","skill_id":"11000000-0000-0000-0000-000000000001","skill_name":"Handstand","stage_name":"Wall","drill_ref":"33000000-0000-0000-0000-000000000001","sets":[{"n":1,"target":30,"actual":30,"completed":true},{"n":2,"target":30,"actual":28,"completed":true}]}]}'::jsonb);
-- same date, PHYSIQUE session with an exercise that has the SAME name/type: must not interact
select public.save_workout_session('{"client_id":"52000000-0000-0000-0000-000000000002","name":"Push","scheduled_date":"2026-12-14","local_date":"2026-12-14","started_at":"2026-12-14T18:00:00Z","ended_at":"2026-12-14T18:30:00Z","active_seconds":1800,"status":"completed","exercises":[
 {"position":0,"name":"Wall hold","type":"hold_time","status":"completed","sets":[{"n":1,"target":30,"actual":90,"completed":true}]}]}'::jsonb) is not null as physique_saved;
select 'both systems same day:', system, status from scheduled_sessions where session_date='2026-12-14' order by system;
-- RENAME skill + drill + stage, change current stage (ids unchanged)
select public.save_skill('{"id":"11000000-0000-0000-0000-000000000001","name":"Handstand (renamed)","notes":"","current_stage_id":"22000000-0000-0000-0000-000000000002",
 "stages":[{"id":"22000000-0000-0000-0000-000000000001","name":"Wall (renamed)","achieved_on":"2026-12-14"},{"id":"22000000-0000-0000-0000-000000000002","name":"Freestanding","achieved_on":null}],
 "drills":[{"id":"33000000-0000-0000-0000-000000000001","name":"Wall hold (renamed)","type":"hold_time","sets":3,"target":45,"rest":null,"notes":""},{"id":"33000000-0000-0000-0000-000000000002","name":"Kick-ups","type":"attempts","sets":3,"target":5,"rest":null,"notes":""}]}'::jsonb);
select 'history after rename (must be unchanged):', se.name, se.skill_name, se.stage_name from session_exercises se join workout_sessions ws on ws.id=se.session_id where ws.system='skill';
select 'both stages kept, current moved:', (select count(*) from skill_stages), (select name from skill_stages where id=(select current_stage_id from skills)) ;
-- S2: drill renamed, but its history follows the drill id -> beats 30 with 40 => record
select 'S2', public.save_workout_session('{"system":"skill","client_id":"51000000-0000-0000-0000-000000000003","name":"Handstand day","template_id":"44000000-0000-0000-0000-000000000001","scheduled_date":null,"local_date":"2026-12-15","started_at":"2026-12-15T08:00:00Z","ended_at":"2026-12-15T08:20:00Z","active_seconds":1200,"status":"completed","exercises":[
 {"position":0,"name":"Wall hold (renamed)","type":"hold_time","status":"completed","skill_id":"11000000-0000-0000-0000-000000000001","skill_name":"Handstand (renamed)","stage_name":"Freestanding","drill_ref":"33000000-0000-0000-0000-000000000001","sets":[{"n":1,"target":45,"actual":40,"completed":true}]}]}'::jsonb);
select 'records:', system, subject_name, value from personal_records where system='skill' or subject_name like '%Wall hold%' order by system;
select 'prior skill (follows rename):', public.exercise_prior('[{"name":"Wall hold (renamed)","mtype":"hold_time","system":"skill","skill":"Handstand (renamed)","drill":"33000000-0000-0000-0000-000000000001"}]'::jsonb);
select 'prior physique same name (separate):', public.exercise_prior('[{"name":"Wall hold","mtype":"hold_time"}]'::jsonb);
-- DELETE the drill, a stage, then the whole skill: history stays
select public.save_skill('{"id":"11000000-0000-0000-0000-000000000001","name":"Handstand (renamed)","notes":"","current_stage_id":"22000000-0000-0000-0000-000000000002",
 "stages":[{"id":"22000000-0000-0000-0000-000000000002","name":"Freestanding","achieved_on":null}],"drills":[{"id":"33000000-0000-0000-0000-000000000002","name":"Kick-ups","type":"attempts","sets":3,"target":5,"rest":null,"notes":""}]}'::jsonb);
select 'after deleting drill+stage: drills', (select count(*) from skill_drills), 'stages', (select count(*) from skill_stages), 'template links', (select count(*) from skill_template_drills), 'current', (select current_stage_id is not null from skills);
delete from skills where id='11000000-0000-0000-0000-000000000001';
select 'after deleting skill: history exercises', (select count(*) from session_exercises where skill_name is not null), 'sets', (select count(*) from session_sets), 'records', (select count(*) from personal_records);
-- another user cannot touch this skill id, nor see anything
set request.jwt.claim.sub='bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin perform public.save_skill('{"id":"11000000-0000-0000-0000-000000000001","name":"hijack","stages":[],"drills":[]}'::jsonb); raise notice 'FAIL B overwrote A'; exception when others then raise notice 'ok: B cannot overwrite A skill (%)', sqlerrm; end $$;
select 'B sees skill sessions:', count(*) from workout_sessions where system='skill';
