\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
insert into auth.users(id,email) values ('aaaaaaaa-0000-0000-0000-000000000001','a@x.com'),('bbbbbbbb-0000-0000-0000-000000000002','b@x.com') on conflict do nothing;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'profile rows visible to A:', count(*) from profiles;
select public.save_workout(gen_random_uuid(),'Push','', '[{"name":"Push-ups","type":"reps","rest":null,"notes":"","sets":[15,15,12]},{"name":"Plank","type":"hold_time","rest":60,"notes":"","sets":[45,45]}]'::jsonb);
select public.save_workout(gen_random_uuid(),'Pull','', '[{"name":"Pull-ups","type":"reps","rest":null,"notes":"","sets":[8,8]}]'::jsonb);
select public.save_weekly_routine('["Push","Pull",null,"Pull",null,null,null]'::jsonb);
-- Wed 2026-12-02 is today for the first load; nothing exists before it
select public.materialize_physique('2026-12-02');
select 'after first load (expect none: Wed is rest):', count(*) from scheduled_sessions;
select public.materialize_physique('2026-12-03');   -- Thu
select 'Thu load:', session_date, name, status from scheduled_sessions order by session_date;
-- user edits routine Thu->Push (affects only future); next load is Mon 2026-12-07 (Fri/Sat/Sun were never opened)
select public.save_weekly_routine('["Push","Pull",null,"Push",null,null,null]'::jsonb);
select public.materialize_physique('2026-12-07');
select 'Mon load:', session_date, name, status from scheduled_sessions order by session_date;
