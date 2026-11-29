\pset tuples_only on
set role authenticated; set request.jwt.claim.sub='bbbbbbbb-0000-0000-0000-000000000002';
delete from skills where id='11000000-0000-0000-0000-000000000001';   -- remove the row B created in the flawed test
set request.jwt.claim.sub='cccccccc-0000-0000-0000-000000000003';
select public.save_skill('{"id":"11000000-0000-0000-0000-000000000001","name":"Handstand","notes":"","current_stage_id":null,"stages":[],"drills":[]}'::jsonb);
set request.jwt.claim.sub='bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin perform public.save_skill('{"id":"11000000-0000-0000-0000-000000000001","name":"hijack","stages":[],"drills":[]}'::jsonb); raise notice 'FAIL B overwrote A'; exception when others then raise notice 'ok: B cannot overwrite an existing skill of A (%)', sqlerrm; end $$;
select 'A skill name still:', (select name from skills where id='11000000-0000-0000-0000-000000000001') is null as invisible_to_B;
reset role; select 'A skill name as owner:', name from skills where id='11000000-0000-0000-0000-000000000001';
