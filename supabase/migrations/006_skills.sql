-- CALIX Phase 5: skills. Run ONCE in the Supabase SQL Editor, after 001 to 005.
-- Everything is security invoker (Row Level Security still applies) with explicit grants.
-- History rule: finished sessions store their OWN copy of the skill name, stage name and drill name (plain text, no foreign keys),
-- so renaming, editing or deleting a skill, stage, drill or session template can never change or remove a past record.

-- 1. Snapshot columns on executed exercises. skill_ref / drill_ref are plain ids WITHOUT foreign keys on purpose.
alter table public.session_exercises add column skill_name text, add column stage_name text, add column skill_ref uuid, add column drill_ref uuid;
create index session_exercises_history_idx on public.session_exercises (user_id, measurement_type, lower(name));
create index session_exercises_drill_idx on public.session_exercises (user_id, drill_ref) where drill_ref is not null;

-- 2. Save one skill with its stages and drills. Rows are matched by id and updated in place (never deleted and re-created),
--    so stage dates, the current stage and the links from skill sessions to drills survive every edit.
create function public.save_skill(p jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid := (p->>'id')::uuid; v_cur uuid := nullif(p->>'current_stage_id', '')::uuid; x jsonb; n int;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if nullif(btrim(p->>'name'), '') is null or char_length(btrim(p->>'name')) > 60 then raise exception 'skill name must be 1 to 60 characters' using errcode = '22023'; end if;
  if jsonb_typeof(p->'stages') <> 'array' or jsonb_array_length(p->'stages') > 40 then raise exception 'at most 40 stages' using errcode = '22023'; end if;
  if jsonb_typeof(p->'drills') <> 'array' or jsonb_array_length(p->'drills') > 40 then raise exception 'at most 40 drills' using errcode = '22023'; end if;
  insert into skills (id, user_id, name, notes, archived) values (v_id, v_uid, btrim(p->>'name'), nullif(p->>'notes', ''), coalesce((p->>'archived')::boolean, false))
  on conflict (id) do update set name = excluded.name, notes = excluded.notes, archived = excluded.archived, updated_at = now();
  n := 0;
  for x in select * from jsonb_array_elements(p->'stages') loop
    n := n + 1;
    if nullif(btrim(x->>'name'), '') is null then raise exception 'every stage needs a name' using errcode = '22023'; end if;
    insert into skill_stages (id, user_id, skill_id, position, name, achieved_on, notes)
    values ((x->>'id')::uuid, v_uid, v_id, n, btrim(x->>'name'), nullif(x->>'achieved_on', '')::date, nullif(x->>'notes', ''))
    on conflict (id) do update set position = excluded.position, name = excluded.name, achieved_on = excluded.achieved_on, notes = excluded.notes, updated_at = now()
      where skill_stages.skill_id = v_id;
  end loop;
  update skills set current_stage_id = (select s.id from skill_stages s where s.id = v_cur and s.skill_id = v_id and s.user_id = v_uid)
   where id = v_id and user_id = v_uid;
  delete from skill_stages where skill_id = v_id and user_id = v_uid and id <> all (coalesce((select array_agg((s->>'id')::uuid) from jsonb_array_elements(p->'stages') s), '{}'));
  n := 0;
  for x in select * from jsonb_array_elements(p->'drills') loop
    n := n + 1;
    if nullif(btrim(x->>'name'), '') is null then raise exception 'every drill needs a name' using errcode = '22023'; end if;
    insert into skill_drills (id, user_id, skill_id, position, name, measurement_type, sets, target, rest_seconds, notes)
    values ((x->>'id')::uuid, v_uid, v_id, n, btrim(x->>'name'), (x->>'type')::measurement_type, (x->>'sets')::int, (x->>'target')::numeric, nullif(x->>'rest', '')::int, nullif(x->>'notes', ''))
    on conflict (id) do update set position = excluded.position, name = excluded.name, measurement_type = excluded.measurement_type, sets = excluded.sets,
      target = excluded.target, rest_seconds = excluded.rest_seconds, notes = excluded.notes, updated_at = now() where skill_drills.skill_id = v_id;
  end loop;
  delete from skill_drills where skill_id = v_id and user_id = v_uid and id <> all (coalesce((select array_agg((d->>'id')::uuid) from jsonb_array_elements(p->'drills') d), '{}'));
end $$;

-- 3. Save one skill session template (an ordered list of drills, which may come from different skills).
create function public.save_skill_template(p jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid := (p->>'id')::uuid; x text; n int := 0;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if nullif(btrim(p->>'name'), '') is null or char_length(btrim(p->>'name')) > 60 then raise exception 'session name must be 1 to 60 characters' using errcode = '22023'; end if;
  if jsonb_typeof(p->'drills') <> 'array' or jsonb_array_length(p->'drills') > 40 then raise exception 'at most 40 drills' using errcode = '22023'; end if;
  insert into skill_session_templates (id, user_id, name) values (v_id, v_uid, btrim(p->>'name'))
  on conflict (id) do update set name = excluded.name, updated_at = now();
  delete from skill_template_drills where template_id = v_id and user_id = v_uid;
  for x in select jsonb_array_elements_text(p->'drills') loop
    n := n + 1; insert into skill_template_drills (user_id, template_id, drill_id, position) values (v_uid, v_id, x::uuid, n);
  end loop;
end $$;

-- 4. The skill weekly schedule: 7 entries (Monday first), each a template id or null for no skill session.
create function public.save_skill_weekly_plan(p_days jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); i int;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) <> 7 then raise exception 'need exactly 7 days' using errcode = '22023'; end if;
  for i in 0..6 loop
    insert into skill_weekly_plan (user_id, weekday, template_id) values (v_uid, i, nullif(p_days->>i, '')::uuid)
    on conflict (user_id, weekday) do update set template_id = excluded.template_id, updated_at = now();
  end loop;
end $$;

-- 5. Lazy dated skill sessions: same rules as physique (rows only up to today, never for rest days, past unfinished days become Skipped).
create function public.materialize_skill(p_today date) returns void
language plpgsql security invoker set search_path = public as $$
declare v_start date;
begin
  select coalesce(max(session_date) + 1, p_today) into v_start
    from scheduled_sessions where user_id = auth.uid() and system = 'skill' and session_date <= p_today;
  v_start := greatest(v_start, p_today - 60);
  insert into scheduled_sessions (system, session_date, skill_template_id, name)
  select 'skill', d::date, t.id, t.name
    from generate_series(v_start::timestamp, p_today::timestamp, interval '1 day') d
    join skill_weekly_plan wp on wp.user_id = auth.uid() and wp.weekday = extract(isodow from d)::int - 1
    join skill_session_templates t on t.id = wp.template_id and t.user_id = wp.user_id
   where not exists (select 1 from scheduled_sessions s where s.user_id = auth.uid() and s.system = 'skill' and s.session_date = d::date);
  update scheduled_sessions set status = 'skipped'
   where user_id = auth.uid() and system = 'skill' and session_date < p_today and status = 'scheduled';
end $$;

-- 6. Saving a finished session now works for both systems. A drill's earlier performances are found by its drill id (so they follow a rename)
--    OR by skill name + drill name + measurement type (so they reconnect if the drill is re-created). Physique and skill never compare with each other.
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
      insert into scheduled_sessions (system, session_date, workout_id, skill_template_id, name) values (v_sys, v_date, v_wid, v_tid, p->>'name') returning id into v_sched;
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
    insert into session_exercises (session_id, position, name, measurement_type, status, rest_seconds, notes, skill_name, stage_name, skill_ref, drill_ref)
    values (v_sid, (e->>'position')::int, e->>'name', v_type, e->>'status', nullif(e->>'rest', '')::int, nullif(e->>'notes', ''),
            nullif(v_skill, ''), nullif(e->>'stage_name', ''), nullif(e->>'skill_id', '')::uuid, v_drill)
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

-- 7. Previous performance, same matching rules. p_items = [{ name, mtype, system?, skill?, drill? }] -> [{ ..., prev: { date, sets }, best }].
create or replace function public.exercise_prior(p_items jsonb) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'mtype', i.mtype, 'system', i.system, 'skill', i.skill, 'drill', i.drill, 'prev', r.prev, 'best', r.best)), '[]'::jsonb)
  from jsonb_to_recordset(p_items) as i(name text, mtype text, system text, skill text, drill text)
  left join lateral (
    select
      (select jsonb_build_object('date', ws.started_at, 'sets',
          (select jsonb_agg(st.actual order by st.set_number) from session_sets st
            where st.session_exercise_id = se.id and st.user_id = se.user_id and st.completed and st.actual is not null))
         from session_exercises se join workout_sessions ws on ws.id = se.session_id and ws.user_id = se.user_id
        where se.user_id = auth.uid() and ws.system = coalesce(i.system, 'physique')::session_system and se.measurement_type = i.mtype::measurement_type
          and ((nullif(i.drill, '') is not null and se.drill_ref = i.drill::uuid) or (lower(se.name) = lower(i.name) and coalesce(se.skill_name, '') = coalesce(i.skill, '')))
          and exists (select 1 from session_sets x where x.session_exercise_id = se.id and x.user_id = se.user_id and x.completed and x.actual is not null)
        order by ws.started_at desc limit 1) as prev,
      (select max(st.actual) from session_sets st join session_exercises se on se.id = st.session_exercise_id and se.user_id = st.user_id
         join workout_sessions ws on ws.id = se.session_id and ws.user_id = se.user_id
        where st.user_id = auth.uid() and ws.system = coalesce(i.system, 'physique')::session_system and se.measurement_type = i.mtype::measurement_type
          and ((nullif(i.drill, '') is not null and se.drill_ref = i.drill::uuid) or (lower(se.name) = lower(i.name) and coalesce(se.skill_name, '') = coalesce(i.skill, '')))
          and st.completed and st.actual is not null) as best
  ) r on true;
$$;

revoke execute on function public.save_skill(jsonb), public.save_skill_template(jsonb), public.save_skill_weekly_plan(jsonb), public.materialize_skill(date) from public, anon;
grant execute on function public.save_skill(jsonb), public.save_skill_template(jsonb), public.save_skill_weekly_plan(jsonb), public.materialize_skill(date) to authenticated;
notify pgrst, 'reload schema';
