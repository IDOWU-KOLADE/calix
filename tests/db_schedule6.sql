-- Phase 6 schedule tests. Fixed "today" = Wed 2026-12-09 (week Mon 12-07 .. Sun 12-13). Run on the stub DB after migrations 001, 003-007.
\set ON_ERROR_STOP off
\pset tuples_only on
insert into auth.users(id,email) values ('aaaaaaaa-0000-0000-0000-00000000000a','a@x'),('bbbbbbbb-0000-0000-0000-00000000000b','b@x');
\set A '\'aaaaaaaa-0000-0000-0000-00000000000a\''
\set B '\'bbbbbbbb-0000-0000-0000-00000000000b\''
-- setup as the real user A (routine: Mon Chest, Tue Pull, Thu Legs, Fri Push; skill session on Tue and Thu)
set role authenticated; select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}',false) \gset
select public.save_weekly_routine('["Chest","Pull",null,"Legs","Push",null,null]'::jsonb) \gset
insert into skill_session_templates(name) values ('Handstand session');
select id as chest from workouts where name='Chest' \gset
select id as pull  from workouts where name='Pull'  \gset
select id as legs  from workouts where name='Legs'  \gset
select id as push  from workouts where name='Push'  \gset
select id as hs    from skill_session_templates \gset
insert into skill_weekly_plan(weekday,template_id) values (1,:'hs'),(3,:'hs');
-- history: Monday Chest completed, Tuesday Pull missed (skipped)
insert into scheduled_sessions(system,session_date,workout_id,name,status) values ('physique','2026-12-07',:'chest','Chest','completed'),('physique','2026-12-08',:'pull','Pull','skipped');
\echo '=== 1. week view (Mon done, Tue missed, Wed rest, Thu/Fri routine, Sat/Sun rest)'
select (d->>'date')||' '||(d->>'kind')||' '||coalesce(d->>'status','-')||' '||coalesce(d->>'name','-')||' movable='||(d->>'movable') from jsonb_array_elements(public.schedule_week('physique','2026-12-07','2026-12-09')) d;
\echo '=== 2. move Thu Legs to Sat (rest): one-time. EXPECT routine untouched'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-10','kind','rest'), jsonb_build_object('date','2026-12-12','kind','session','ref',:'legs','name','Legs','moved_from','2026-12-10')));
select 'Thu: '||(public.schedule_slot('physique','2026-12-10','2026-12-09'))::text;
select 'Sat: '||(public.schedule_slot('physique','2026-12-12','2026-12-09'))::text;
select 'routine Thu still Legs (expect 1): '||count(*) from weekly_plan wp join workouts w on w.id=wp.workout_id where wp.weekday=3 and w.name='Legs';
\echo '=== 3. reschedule the missed Tue Pull to today (Wed, a rest day)'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-08','kind','rest'), jsonb_build_object('date','2026-12-09','kind','session','ref',:'pull','name','Pull','moved_from','2026-12-08')));
select 'Wed row: '||status||' moved_from='||rescheduled_from from scheduled_sessions where session_date='2026-12-09';
select 'Tue rows left (expect 0): '||count(*) from scheduled_sessions where session_date='2026-12-08';
select public.materialize_physique('2026-12-09'); select public.materialize_physique('2026-12-09');
select 'after reload x2: Tue rows (expect 0) / Wed rows (expect 1): '||(select count(*) from scheduled_sessions where session_date='2026-12-08')||' / '||(select count(*) from scheduled_sessions where session_date='2026-12-09');
\echo '=== 4. swap Fri Push <-> Sat Legs (both future)'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-11','kind','session','ref',:'legs','name','Legs','moved_from','2026-12-10'), jsonb_build_object('date','2026-12-12','kind','session','ref',:'push','name','Push','moved_from','2026-12-11')));
select 'Fri: '||((public.schedule_slot('physique','2026-12-11','2026-12-09'))->>'name')||' / Sat: '||((public.schedule_slot('physique','2026-12-12','2026-12-09'))->>'name');
\echo '=== 5. REFUSALS (each must say ERROR)'
\echo '5a finished session:'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-07','kind','rest'), jsonb_build_object('date','2026-12-13','kind','session','ref',:'chest','name','Chest')));
\echo '5b onto a day that has passed:'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-11','kind','rest'), jsonb_build_object('date','2026-12-08','kind','session','ref',:'legs','name','Legs')));
\echo '5c across weeks:'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-12','kind','rest'), jsonb_build_object('date','2026-12-14','kind','session','ref',:'push','name','Push')));
\echo '5d a session would be lost (rest only):'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-11','kind','rest')));
\echo '5e a different session appears (not a move):'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-11','kind','rest'), jsonb_build_object('date','2026-12-13','kind','session','ref',:'chest','name','Chest')));
\echo '5f same day twice:'
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-11','kind','rest'), jsonb_build_object('date','2026-12-11','kind','rest')));
\echo '5g workout in progress that day:'
insert into active_sessions(system,state) values ('physique','{"scheduledDate":"2026-12-12","system":"physique"}'::jsonb);
select public.apply_schedule_changes('physique','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-12','kind','rest'), jsonb_build_object('date','2026-12-13','kind','session','ref',:'push','name','Push')));
select 'Sat movable while in progress (expect false): '||(d->>'movable') from jsonb_array_elements(public.schedule_week('physique','2026-12-07','2026-12-09')) d where d->>'date'='2026-12-12';
delete from active_sessions;
select 'state unchanged after refusals: Fri/Sat = '||((public.schedule_slot('physique','2026-12-11','2026-12-09'))->>'name')||'/'||((public.schedule_slot('physique','2026-12-12','2026-12-09'))->>'name');
\echo '=== 6. skill system is independent'
select public.apply_schedule_changes('skill','2026-12-09', jsonb_build_array(jsonb_build_object('date','2026-12-10','kind','rest'), jsonb_build_object('date','2026-12-13','kind','session','ref',:'hs','name','Handstand session','moved_from','2026-12-10')));
select 'skill Thu: '||((public.schedule_slot('skill','2026-12-10','2026-12-09'))->>'kind')||' / skill Sun: '||((public.schedule_slot('skill','2026-12-13','2026-12-09'))->>'name')||' / physique Sun: '||((public.schedule_slot('physique','2026-12-13','2026-12-09'))->>'kind');
\echo '=== 7. day arrives: Fri 12-11 becomes today'
select public.materialize_physique('2026-12-11');
select (session_date::text)||' '||status||' '||name||coalesce(' moved_from='||rescheduled_from::text,'') from scheduled_sessions where system='physique' order by session_date;
select 'physique overrides before today (expect 0): '||count(*) from schedule_overrides where system='physique' and session_date < '2026-12-11';
select 'Thu 12-10 recreated from routine? (expect 0 rows): '||count(*) from scheduled_sessions where session_date='2026-12-10' and system='physique';
\echo '=== 8. "update my routine": swap Tue and Thu of NEXT week for good (permanent)'
select public.apply_schedule_changes('physique','2026-12-11', jsonb_build_array(jsonb_build_object('date','2026-12-15','kind','session','ref',:'legs','name','Legs','moved_from','2026-12-17'), jsonb_build_object('date','2026-12-17','kind','session','ref',:'pull','name','Pull','moved_from','2026-12-15')), true);   -- the app may still send moved_from; a permanent change must leave no overrides
select 'routine now: Tue='||(select w.name from weekly_plan wp join workouts w on w.id=wp.workout_id where wp.weekday=1)||' Thu='||(select w.name from weekly_plan wp join workouts w on w.id=wp.workout_id where wp.weekday=3);
select 'leftover overrides in next week (expect 0): '||count(*) from schedule_overrides where session_date >= '2026-12-14';
\echo 'permanent with 3 days (expect ERROR):'
select public.apply_schedule_changes('physique','2026-12-11', jsonb_build_array(jsonb_build_object('date','2026-12-15','kind','rest'), jsonb_build_object('date','2026-12-16','kind','rest'), jsonb_build_object('date','2026-12-17','kind','rest')), true);
\echo '=== 9. deleting a workout removes its future overrides but never rows (history)'
select public.apply_schedule_changes('physique','2026-12-11', jsonb_build_array(jsonb_build_object('date','2026-12-15','kind','rest'), jsonb_build_object('date','2026-12-16','kind','session','ref',:'legs','name','Legs','moved_from','2026-12-15')));
select 'Wed 12-16 override before delete: '||count(*) from schedule_overrides where session_date='2026-12-16';
delete from workouts where id=:'legs';
select 'override after delete (expect 0) / rows kept (expect >=1): '||(select count(*) from schedule_overrides where session_date='2026-12-16')||' / '||(select count(*) from scheduled_sessions where system='physique');
-- ---------- security
\echo '=== 10. user B'
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}',false) \gset
select 'B sees overrides/state (expect 0/0): '||(select count(*) from schedule_overrides)||'/'||(select count(*) from schedule_state);
select 'B week view contains none of A''s sessions (expect 0): '||count(*) from jsonb_array_elements(public.schedule_week('physique','2026-12-07','2026-12-11')) d where d->>'kind' <> 'rest';
\echo 'B tries to place A''s workout (EXPECT ERROR):'
select public.apply_schedule_changes('physique','2026-12-11', jsonb_build_array(jsonb_build_object('date','2026-12-12','kind','rest'), jsonb_build_object('date','2026-12-13','kind','session','ref',:'push','name','Push')));
\echo 'B attaches A''s workout to B''s own override (EXPECT foreign key ERROR):'
insert into schedule_overrides(system,session_date,kind,workout_id) values ('physique','2026-12-20','session',:'push');
\echo 'B writes an override for A directly (EXPECT ERROR):'
insert into schedule_overrides(user_id,system,session_date,kind) values (:A,'physique','2026-12-20','rest');
\echo 'B deletes A overrides (expect 0 rows):'
delete from schedule_overrides;
reset role;
select 'A overrides intact (expect >=1): '||count(*) from schedule_overrides where user_id=:A;
set role anon; \echo 'anon (EXPECT permission denied):'
select count(*) from schedule_overrides; select public.schedule_week('physique','2026-12-07','2026-12-09');
reset role;
\echo '=== 11. every table has RLS forced; every new function is invoker with grants'
select 'public tables without forced RLS (expect 0): '||count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relforcerowsecurity;
select 'new functions that are SECURITY DEFINER (expect 0): '||count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('apply_schedule_changes','schedule_week','schedule_slot','schedule_template','materialize_physique','materialize_skill') and p.prosecdef;
