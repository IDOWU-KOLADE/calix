-- CALIX migration 010: reusable workout blocks, combined sessions, immediate weekly-structure updates.
-- ADDITIVE and RE-RUNNABLE. Needs 001-009. Nothing is dropped; existing weeks become one-block weeks automatically.
-- BACK UP FIRST (Profile > Export my data). Run once in the Supabase SQL Editor: New query, paste ALL, Run.
-- NOT RUN by the author (no PostgreSQL available): tests/db_phase9.sql must be run before trusting it beyond reading.

-- 1. Weekly structure as an ordered list of blocks per day ------------------------------------------------------------------------------
create table if not exists public.weekly_plan_blocks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),
  position int not null check (position between 1 and 6),
  workout_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, weekday, position),
  unique (user_id, weekday, workout_id),
  foreign key (workout_id, user_id) references public.workouts (id, user_id) on delete cascade);
alter table public.weekly_plan_blocks enable row level security;
alter table public.weekly_plan_blocks force row level security;
do $$ declare c text; begin
  foreach c in array array['select','insert','update','delete'] loop
    if not exists (select 1 from pg_policies where schemaname='public' and tablename='weekly_plan_blocks' and policyname='own '||c) then
      execute format('create policy %I on public.weekly_plan_blocks for %s to authenticated %s', 'own '||c, c,
        case c when 'select' then 'using (user_id = (select auth.uid()))' when 'insert' then 'with check (user_id = (select auth.uid()))'
               when 'update' then 'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))' else 'using (user_id = (select auth.uid()))' end);
    end if; end loop; end $$;
grant select, insert, update, delete on public.weekly_plan_blocks to authenticated;
revoke all on public.weekly_plan_blocks from anon;
drop trigger if exists set_updated_at on public.weekly_plan_blocks;
create trigger set_updated_at before update on public.weekly_plan_blocks for each row execute function public.set_updated_at();

-- existing one-workout days become one-block days (re-runnable)
insert into public.weekly_plan_blocks (user_id, weekday, position, workout_id)
select wp.user_id, wp.weekday, 1, wp.workout_id from public.weekly_plan wp where wp.workout_id is not null
on conflict do nothing;

-- 2. New columns -----------------------------------------------------------------------------------------------------------------------
alter table public.scheduled_sessions add column if not exists block_ids uuid[];
alter table public.schedule_overrides add column if not exists block_ids uuid[];
alter table public.session_exercises add column if not exists section text;

-- 3. Helpers -----------------------------------------------------------------------------------------------------------------------------
create or replace function public.json_uuid_array(j jsonb) returns uuid[]
language sql immutable set search_path = public as $$
  select case when j is not null and jsonb_typeof(j) = 'array' and jsonb_array_length(j) > 0
              then (select array_agg(x.v::uuid order by x.o) from jsonb_array_elements_text(j) with ordinality as x(v, o)) end $$;

-- ordered block ids of one weekday (falls back to the old single workout if the blocks table has nothing for that day)
create or replace function public.plan_blocks(p_user uuid, p_wd int) returns uuid[]
language sql stable security invoker set search_path = public as $$
  select coalesce(
    (select array_agg(b.workout_id order by b.position) from weekly_plan_blocks b where b.user_id = p_user and b.weekday = p_wd),
    (select array[wp.workout_id] from weekly_plan wp where wp.user_id = p_user and wp.weekday = p_wd and wp.workout_id is not null),
    '{}'::uuid[]) $$;

create or replace function public.compose_name(p_user uuid, p_ids uuid[]) returns text
language sql stable security invoker set search_path = public as $$
  select string_agg(upper(w.name), ' + ' order by x.o) from unnest(p_ids) with ordinality as x(id, o) join workouts w on w.id = x.id and w.user_id = p_user $$;

-- keeps the old weekly_plan.workout_id equal to the FIRST block (so older app versions still show something sensible)
create or replace function public.sync_plan_first() returns trigger
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid; v_wd int;
begin
  if tg_op = 'DELETE' then v_uid := old.user_id; v_wd := old.weekday; else v_uid := new.user_id; v_wd := new.weekday; end if;
  update weekly_plan set workout_id = (select b.workout_id from weekly_plan_blocks b where b.user_id = v_uid and b.weekday = v_wd order by b.position limit 1), updated_at = now()
   where user_id = v_uid and weekday = v_wd;
  return null;
end $$;
drop trigger if exists sync_plan_first on public.weekly_plan_blocks;
create trigger sync_plan_first after insert or update or delete on public.weekly_plan_blocks for each row execute function public.sync_plan_first();

-- 4. Refresh UNSTARTED sessions from today onward after the routine changed ---------------------------------------------------------------
-- Fixes "Home still shows the old workout". Future days are normally virtual (read live from the routine, so they follow an edit instantly); this also
-- repairs any dated row that exists for today or a later date. A row is rewritten only if ALL of these hold: status "scheduled"; not moved on purpose
-- (rescheduled_from empty); no one-time override for that date; no saved workout linked to it; no workout running on it (server copy or this device's date list).
-- If the routine now says rest for that date, the unstarted row is removed. Finished (completed/partial/cancelled/skipped) rows are never touched.
create or replace function public.refresh_unstarted(p_today date, p_locked date[] default '{}') returns void
language plpgsql security invoker set search_path = public as $$
declare r scheduled_sessions%rowtype; pb uuid[];
begin
  if auth.uid() is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  for r in select * from scheduled_sessions
            where user_id = auth.uid() and system = 'physique' and session_date >= p_today and status = 'scheduled' and rescheduled_from is null
            order by session_date
  loop
    if r.session_date = any (coalesce(p_locked, '{}')) then continue; end if;
    if exists (select 1 from workout_sessions ws where ws.user_id = auth.uid() and ws.scheduled_session_id = r.id) then continue; end if;
    if exists (select 1 from active_sessions a where a.user_id = auth.uid() and a.system = 'physique' and a.state->>'scheduledDate' = r.session_date::text) then continue; end if;
    if exists (select 1 from schedule_overrides o where o.user_id = auth.uid() and o.system = 'physique' and o.session_date = r.session_date) then continue; end if;
    pb := plan_blocks(auth.uid(), extract(isodow from r.session_date)::int - 1);
    if cardinality(pb) = 0 then
      delete from scheduled_sessions where id = r.id and user_id = auth.uid();
    else
      update scheduled_sessions set workout_id = pb[1], block_ids = pb, name = coalesce(compose_name(auth.uid(), pb), name) where id = r.id and user_id = auth.uid();
    end if;
  end loop;
end $$;

-- 5. Save the weekly structure: ids only, never creates a workout -------------------------------------------------------------------------
create or replace function public.save_weekly_structure(p_days jsonb, p_today date, p_locked date[] default '{}') returns void
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); i int; ids uuid[]; k int;
begin
  if v_uid is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) <> 7 then raise exception 'Expected 7 days.' using errcode = '22023'; end if;
  for i in 0..6 loop
    if jsonb_typeof(p_days->i) <> 'array' then raise exception 'Each day must be a list of workout blocks.' using errcode = '22023'; end if;
    ids := coalesce(json_uuid_array(p_days->i), '{}'::uuid[]);
    if cardinality(ids) > 6 then raise exception 'A day can combine at most 6 workout blocks.' using errcode = '22023'; end if;
    if (select count(distinct x) from unnest(ids) x) <> cardinality(ids) then raise exception 'The same workout block cannot be used twice in one day.' using errcode = '22023'; end if;
    if (select count(*) from workouts w where w.user_id = v_uid and not w.archived and w.id = any (ids)) <> cardinality(ids) then
      raise exception 'Unknown workout block. Create it under Manage Workouts first.' using errcode = '22023'; end if;
    delete from weekly_plan_blocks where user_id = v_uid and weekday = i;
    for k in 1..cardinality(ids) loop
      insert into weekly_plan_blocks (user_id, weekday, position, workout_id) values (v_uid, i, k, ids[k]);
    end loop;
    insert into weekly_plan (user_id, weekday, workout_id) values (v_uid, i, ids[1])
      on conflict (user_id, weekday) do update set workout_id = excluded.workout_id, updated_at = now();
  end loop;
  perform refresh_unstarted(p_today, p_locked);
end $$;

-- the original function stays for older app versions and the one-time import of a Phase 1 routine; it now keeps the blocks table in step
create or replace function public.save_weekly_routine(p_days jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare uid uuid := auth.uid(); i int; nm text; wid uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) <> 7 then
    raise exception 'expected an array of 7 days' using errcode = '22023'; end if;
  for i in 0..6 loop
    nm := nullif(btrim(p_days->>i), '');
    wid := null;
    if nm is not null then
      select id into wid from workouts where user_id = uid and not archived and lower(name) = lower(nm);
      if wid is null then insert into workouts(user_id, name) values (uid, upper(nm)) returning id into wid; end if;
    end if;
    delete from weekly_plan_blocks where user_id = uid and weekday = i;
    if wid is not null then insert into weekly_plan_blocks (user_id, weekday, position, workout_id) values (uid, i, 1, wid); end if;
    insert into weekly_plan(user_id, weekday, workout_id) values (uid, i, wid)
      on conflict (user_id, weekday) do update set workout_id = excluded.workout_id;
  end loop;
end $$;

-- 6. What the weekly routine says for a date (now a list of blocks) -------------------------------------------------------------------------
create or replace function public.schedule_template(p_system session_system, p_date date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_ref uuid; v_name text; v_blocks uuid[]; wd int := extract(isodow from p_date)::int - 1;
begin
  if p_system = 'physique' then
    v_blocks := plan_blocks(auth.uid(), wd);
    if cardinality(v_blocks) > 0 then v_ref := v_blocks[1]; v_name := compose_name(auth.uid(), v_blocks); end if;
  else
    select t.id, t.name into v_ref, v_name from skill_weekly_plan wp join skill_session_templates t on t.id = wp.template_id and t.user_id = wp.user_id where wp.user_id = auth.uid() and wp.weekday = wd;
  end if;
  return case when v_ref is null or v_name is null then null
              else jsonb_build_object('ref', v_ref, 'name', v_name, 'blocks', case when p_system = 'physique' then to_jsonb(v_blocks) end) end;
end $$;

-- 7. schedule_slot now also reports the blocks of the day
create or replace function public.schedule_slot(p_system session_system, p_date date, p_today date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare r scheduled_sessions%rowtype; o schedule_overrides%rowtype; t jsonb;
begin
  select * into r from scheduled_sessions where user_id = auth.uid() and system = p_system and session_date = p_date;
  if found then
    return jsonb_build_object('kind', 'row', 'status', r.status, 'name', r.name, 'ref', coalesce(r.workout_id, r.skill_template_id), 'row_id', r.id, 'moved_from', r.rescheduled_from,
      'blocks', to_jsonb(coalesce(r.block_ids, case when r.workout_id is not null then array[r.workout_id] end)));
  end if;
  select * into o from schedule_overrides where user_id = auth.uid() and system = p_system and session_date = p_date;
  if found then
    if o.kind = 'rest' then return jsonb_build_object('kind', 'rest', 'status', null, 'overridden', true); end if;
    return jsonb_build_object('kind', 'override', 'status', 'scheduled', 'name', o.name, 'ref', coalesce(o.workout_id, o.skill_template_id), 'moved_from', o.moved_from,
      'blocks', to_jsonb(coalesce(o.block_ids, case when o.workout_id is not null then array[o.workout_id] end)));
  end if;
  if p_date >= p_today then
    t := schedule_template(p_system, p_date);
    if t is not null then return jsonb_build_object('kind', 'template', 'status', 'scheduled', 'name', t->>'name', 'ref', t->>'ref', 'blocks', t->'blocks'); end if;
  end if;
  return jsonb_build_object('kind', 'rest', 'status', null);
end $$;

-- 8. materialize_physique: builds rows from the blocks, then refreshes today's unstarted row
create or replace function public.materialize_physique(p_today date) returns void
language plpgsql security invoker set search_path = public as $$
declare v_start date;
begin
  select coalesce((select materialized_through + 1 from schedule_state where user_id = auth.uid() and system = 'physique'),
                  (select max(session_date) + 1 from scheduled_sessions where user_id = auth.uid() and system = 'physique' and session_date <= p_today),
                  p_today) into v_start;
  v_start := greatest(v_start, p_today - 60);
  insert into scheduled_sessions (system, session_date, workout_id, name, rescheduled_from, block_ids)
  select 'physique', d::date, coalesce(o.workout_id, p.pb[1]), coalesce(o.name, compose_name(auth.uid(), p.pb)), o.moved_from,
         coalesce(o.block_ids, case when cardinality(p.pb) > 0 then p.pb end)
    from generate_series(v_start::timestamp, p_today::timestamp, interval '1 day') d
    left join schedule_overrides o on o.user_id = auth.uid() and o.system = 'physique' and o.session_date = d::date
    cross join lateral (select plan_blocks(auth.uid(), extract(isodow from d)::int - 1) as pb) p
   where not exists (select 1 from scheduled_sessions s where s.user_id = auth.uid() and s.system = 'physique' and s.session_date = d::date)
     and case when o.session_date is not null then o.kind = 'session' else cardinality(p.pb) > 0 end;
  delete from schedule_overrides where user_id = auth.uid() and system = 'physique' and session_date < p_today;
  update scheduled_sessions set status = 'skipped'
   where user_id = auth.uid() and system = 'physique' and session_date < p_today and status = 'scheduled';
  insert into schedule_state (user_id, system, materialized_through) values (auth.uid(), 'physique', p_today - 1)
  on conflict (user_id, system) do update set materialized_through = greatest(schedule_state.materialized_through, excluded.materialized_through);
  perform refresh_unstarted(p_today);
end $$;

-- 9. apply_schedule_changes: same rules as before (same week, nothing lost, finished/active protected); it now also carries the blocks of a moved session
create or replace function public.apply_schedule_changes(p_system session_system, p_today date, p_changes jsonb, p_permanent boolean default false) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid(); c jsonb; d date; v_week date; v_dates date[] := '{}'; v_before text[] := '{}'; v_after text[] := '{}';
  slot jsonb; k text; st text; v_ref uuid; w1 int; w2 int; a uuid; b uuid; o schedule_overrides%rowtype; t jsonb; pa uuid[]; pbk uuid[]; n int;
begin
  if v_uid is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  if p_system = 'physique' then perform materialize_physique(p_today); else perform materialize_skill(p_today); end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) not between 1 and 7 then
    raise exception 'Expected 1 to 7 schedule changes.' using errcode = '22023'; end if;
  for c in select * from jsonb_array_elements(p_changes) loop
    d := (c->>'date')::date;
    if d = any (v_dates) then raise exception 'A day appears twice in the change.' using errcode = '22023'; end if;
    v_dates := v_dates || d;
    if v_week is null then v_week := date_trunc('week', d)::date;
    elsif date_trunc('week', d)::date <> v_week then raise exception 'All changes must be in the same Monday to Sunday week.' using errcode = '22023'; end if;
    slot := schedule_slot(p_system, d, p_today); k := slot->>'kind'; st := slot->>'status';
    if k = 'row' and st in ('completed', 'partial', 'cancelled') then raise exception 'A finished session cannot be moved.' using errcode = '22023'; end if;
    if exists (select 1 from active_sessions x where x.user_id = v_uid and x.system = p_system and x.state->>'scheduledDate' = d::text) then
      raise exception 'A workout is in progress on that day.' using errcode = '22023'; end if;
    if k <> 'rest' then v_before := v_before || coalesce(slot->>'ref', 'n:' || (slot->>'name')); end if;
    if c->>'kind' = 'session' then
      if d < p_today then raise exception 'A session cannot be placed on a day that has passed.' using errcode = '22023'; end if;
      v_after := v_after || coalesce(c->>'ref', 'n:' || (c->>'name'));
    elsif c->>'kind' is distinct from 'rest' then raise exception 'Unknown change kind.' using errcode = '22023'; end if;
  end loop;
  if coalesce(cardinality(v_before), 0) = 0 then raise exception 'There is no session to move.' using errcode = '22023'; end if;
  if (select array_agg(x order by x) from unnest(v_before) x) is distinct from (select array_agg(x order by x) from unnest(v_after) x) then
    raise exception 'Sessions must be moved, never lost or duplicated.' using errcode = '22023'; end if;

  for c in select * from jsonb_array_elements(p_changes) loop
    d := (c->>'date')::date;
    delete from scheduled_sessions where user_id = v_uid and system = p_system and session_date = d and status in ('scheduled', 'skipped');
    delete from schedule_overrides where user_id = v_uid and system = p_system and session_date = d;
    if c->>'kind' = 'session' then
      v_ref := nullif(c->>'ref', '')::uuid;
      if d = p_today then
        insert into scheduled_sessions (system, session_date, workout_id, skill_template_id, name, rescheduled_from, block_ids)
        values (p_system, d, case when p_system = 'physique' then v_ref end, case when p_system = 'skill' then v_ref end, c->>'name', nullif(c->>'moved_from', '')::date,
                case when p_system = 'physique' then json_uuid_array(c->'blocks') end);
      else
        insert into schedule_overrides (system, session_date, kind, workout_id, skill_template_id, name, moved_from, block_ids)
        values (p_system, d, 'session', case when p_system = 'physique' then v_ref end, case when p_system = 'skill' then v_ref end, c->>'name', nullif(c->>'moved_from', '')::date,
                case when p_system = 'physique' then json_uuid_array(c->'blocks') end);
      end if;
    elsif d >= p_today then
      insert into schedule_overrides (system, session_date, kind) values (p_system, d, 'rest');       -- stops the routine re-creating the moved-away session
    end if;
  end loop;

  if p_permanent then
    if cardinality(v_dates) <> 2 then raise exception 'Updating the routine needs exactly two days (a move or a swap).' using errcode = '22023'; end if;
    w1 := extract(isodow from v_dates[1])::int - 1; w2 := extract(isodow from v_dates[2])::int - 1;
    if p_system = 'physique' then
      pa := plan_blocks(v_uid, w1); pbk := plan_blocks(v_uid, w2);
      delete from weekly_plan_blocks where user_id = v_uid and weekday in (w1, w2);
      for n in 1..cardinality(pbk) loop insert into weekly_plan_blocks (user_id, weekday, position, workout_id) values (v_uid, w1, n, pbk[n]); end loop;
      for n in 1..cardinality(pa) loop insert into weekly_plan_blocks (user_id, weekday, position, workout_id) values (v_uid, w2, n, pa[n]); end loop;
      -- (weekly_plan.workout_id follows the first block automatically through the sync_plan_first trigger)
    else
      select template_id into a from skill_weekly_plan where user_id = v_uid and weekday = w1;
      select template_id into b from skill_weekly_plan where user_id = v_uid and weekday = w2;
      insert into skill_weekly_plan (user_id, weekday, template_id) values (v_uid, w1, b), (v_uid, w2, a)
      on conflict (user_id, weekday) do update set template_id = excluded.template_id, updated_at = now();
    end if;
  end if;

  -- tidy: an override that says the same thing as the routine is redundant (this is what makes "update my routine" leave no leftovers).
  -- When the routine itself was just changed, the "moved from" note no longer applies, so it does not keep the override alive.
  for o in select * from schedule_overrides where user_id = v_uid and system = p_system and session_date = any (v_dates) loop
    t := schedule_template(p_system, o.session_date);
    if (o.kind = 'rest' and t is null) or (o.kind = 'session' and (o.moved_from is null or p_permanent) and t is not null and (t->>'ref')::uuid = coalesce(o.workout_id, o.skill_template_id)
       and (p_system = 'skill' or (t->'blocks') is not distinct from to_jsonb(coalesce(o.block_ids, case when o.workout_id is not null then array[o.workout_id] end)))) then
      delete from schedule_overrides where user_id = v_uid and system = p_system and session_date = o.session_date;
    end if;
  end loop;
end $$;

-- 10. save_workout_session: stores each exercise's section (the block it came from) as plain text, so history never depends on the current block
created). Physique and skill never compare with each other.
create or replace function public.save_workout_session(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_cid uuid := (p->>'client_id')::uuid; v_status session_status := (p->>'status')::session_status;
  v_sys session_system := coalesce(nullif(p->>'system', ''), 'physique')::session_system;
  v_sid uuid; v_eid uuid; v_setid uuid; v_wid uuid; v_tid uuid; v_sched uuid; v_date date := nullif(p->>'scheduled_date', '')::date;
  v_local date := coalesce(nullif(p->>'local_date', '')::date, current_date);
  e jsonb; s jsonb; v_type measurement_type; v_prior numeric; v_best numeric; v_best_set uuid; v_prs jsonb := '[]'::jsonb; v_subject text; v_skill text; v_drill uuid;
begin
  if v_uid is null then raise exception 'Not signed in.'; end if;
  if v_status not in ('completed', 'partial', 'cancelled') then raise exception 'Invalid session status.'; end if;
  select id into v_sid from workout_sessions where user_id = v_uid and client_id = v_cid;
  if v_sid is not null then return jsonb_build_object('session_id', v_sid, 'duplicate', true, 'prs', '[]'::jsonb); end if;

  if v_sys = 'physique' then select id into v_wid from workouts where user_id = v_uid and id = nullif(p->>'workout_id', '')::uuid;
  else select id into v_tid from skill_session_templates where user_id = v_uid and id = nullif(p->>'template_id', '')::uuid; end if;   -- null if deleted meanwhile
  if v_date is not null then
    select id into v_sched from scheduled_sessions where user_id = v_uid and system = v_sys and session_date = v_date;
    if v_sched is null then
      insert into scheduled_sessions (system, session_date, workout_id, skill_template_id, name, block_ids) values (v_sys, v_date, v_wid, v_tid, p->>'name', case when v_sys = 'physique' then json_uuid_array(p->'block_ids') end) returning id into v_sched;
    end if;
    update scheduled_sessions set status = v_status
     where id = v_sched and user_id = v_uid and (status in ('scheduled', 'skipped') or v_status = 'completed');
  end if;

  insert into workout_sessions (client_id, scheduled_session_id, system, name, started_at, ended_at, active_seconds, status, notes)
  values (v_cid, v_sched, v_sys, p->>'name', (p->>'started_at')::timestamptz, (p->>'ended_at')::timestamptz,
          (p->>'active_seconds')::int, v_status, nullif(p->>'notes', '')) returning id into v_sid;

  for e in select * from jsonb_array_elements(coalesce(p->'exercises', '[]'::jsonb)) loop
    v_type := (e->>'type')::measurement_type; v_skill := coalesce(nullif(e->>'skill_name', ''), ''); v_drill := nullif(e->>'drill_ref', '')::uuid;
    select max(st.actual) into v_prior from session_sets st
      join session_exercises se on se.id = st.session_exercise_id and se.user_id = st.user_id
      join workout_sessions ws on ws.id = se.session_id and ws.user_id = se.user_id
     where st.user_id = v_uid and ws.system = v_sys and se.measurement_type = v_type and st.completed and st.actual is not null
       and ((v_drill is not null and se.drill_ref = v_drill) or (lower(se.name) = lower(e->>'name') and coalesce(se.skill_name, '') = v_skill));
    insert into session_exercises (session_id, position, name, measurement_type, status, rest_seconds, notes, skill_name, stage_name, skill_ref, drill_ref, section)
    values (v_sid, (e->>'position')::int, e->>'name', v_type, e->>'status', nullif(e->>'rest', '')::int, nullif(e->>'notes', ''),
            nullif(v_skill, ''), nullif(e->>'stage_name', ''), nullif(e->>'skill_id', '')::uuid, v_drill, nullif(upper(btrim(coalesce(e->>'section', ''))), ''))
    returning id into v_eid;
    v_best := null; v_best_set := null;
    for s in select * from jsonb_array_elements(coalesce(e->'sets', '[]'::jsonb)) loop
      insert into session_sets (session_exercise_id, set_number, target, actual, completed, edited)
      values (v_eid, (s->>'n')::int, nullif(s->>'target', '')::numeric, nullif(s->>'actual', '')::numeric,
              coalesce((s->>'completed')::boolean, false), coalesce((s->>'edited')::boolean, false)) returning id into v_setid;
      if coalesce((s->>'completed')::boolean, false) and nullif(s->>'actual', '') is not null
         and (v_best is null or (s->>'actual')::numeric > v_best) then v_best := (s->>'actual')::numeric; v_best_set := v_setid; end if;
    end loop;
    if v_type <> 'custom' and v_prior is not null and v_best is not null and v_best > v_prior then
      v_subject := case when v_skill <> '' then v_skill || ' · ' || (e->>'name') else e->>'name' end;
      insert into personal_records (system, subject_name, measurement_type, value, achieved_on, source_set_id)
      values (v_sys, v_subject, v_type, v_best, v_local, v_best_set);
      v_prs := v_prs || jsonb_build_array(jsonb_build_object('name', e->>'name', 'skill', nullif(v_skill, ''), 'type', v_type, 'value', v_best, 'previous', v_prior));
    end if;
  end loop;

  delete from active_sessions where user_id = v_uid and system = v_sys;
  return jsonb_build_object('session_id', v_sid, 'duplicate', false, 'prs', v_prs);
end $$;

-- 11. reminders (migration 009) use the combined name too
create or replace function public.push_slot(p_user uuid, p_system public.session_system, p_date date, p_today date, p_past boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.scheduled_sessions%rowtype; o public.schedule_overrides%rowtype; v_name text; wd int := extract(isodow from p_date)::int - 1;
begin
  select * into r from public.scheduled_sessions where user_id = p_user and system = p_system and session_date = p_date;
  if found then return jsonb_build_object('kind', 'row', 'status', r.status::text, 'name', r.name); end if;
  select * into o from public.schedule_overrides where user_id = p_user and system = p_system and session_date = p_date;
  if found then
    if o.kind::text = 'rest' then return jsonb_build_object('kind', 'rest'); end if;
    return jsonb_build_object('kind', 'session', 'status', 'scheduled', 'name', o.name);
  end if;
  if p_date >= p_today or p_past then
    if p_system = 'physique' then
      select public.compose_name(p_user, public.plan_blocks(p_user, wd)) into v_name;
    else
      select t.name into v_name from public.skill_weekly_plan wp join public.skill_session_templates t on t.id = wp.template_id and t.user_id = wp.user_id
        where wp.user_id = p_user and wp.weekday = wd;
    end if;
    if v_name is not null then return jsonb_build_object('kind', 'session', 'status', 'scheduled', 'name', v_name); end if;
  end if;
  return jsonb_build_object('kind', 'rest');
end $$;

-- 12. Grants ---------------------------------------------------------------------------------------------------------------------------
revoke execute on function public.json_uuid_array(jsonb) from public, anon;
revoke execute on function public.plan_blocks(uuid, int) from public, anon;
revoke execute on function public.compose_name(uuid, uuid[]) from public, anon;
revoke execute on function public.sync_plan_first() from public, anon;
revoke execute on function public.refresh_unstarted(date, date[]) from public, anon;
revoke execute on function public.save_weekly_structure(jsonb, date, date[]) from public, anon;
grant  execute on function public.json_uuid_array(jsonb), public.plan_blocks(uuid, int), public.compose_name(uuid, uuid[]), public.sync_plan_first() to authenticated;
grant  execute on function public.refresh_unstarted(date, date[]), public.save_weekly_structure(jsonb, date, date[]) to authenticated;
-- push_slot stays server-only (it is SECURITY DEFINER); create or replace keeps its existing grants, repeated here to be explicit
revoke execute on function public.push_slot(uuid, public.session_system, date, date, boolean) from public, anon, authenticated;
notify pgrst, 'reload schema';
