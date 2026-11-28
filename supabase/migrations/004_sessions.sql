-- CALIX Phase 4: workout engine data layer. Run ONCE in the Supabase SQL Editor, after 001 and 003.
-- Every function is security invoker (Row Level Security still applies) and has explicit grants.

-- 1. Lazy creation of dated physique sessions from the weekly routine.
--    Creates rows only for days up to today (never the future), so routine edits only affect future days.
--    Rest days never get a row. Past days still 'scheduled' become 'skipped'. Existing rows are never changed except that skip.
create function public.materialize_physique(p_today date) returns void
language plpgsql security invoker set search_path = public as $$
declare v_start date;
begin
  select coalesce(max(session_date) + 1, p_today) into v_start
    from scheduled_sessions where user_id = auth.uid() and system = 'physique' and session_date <= p_today;
  v_start := greatest(v_start, p_today - 60);
  insert into scheduled_sessions (system, session_date, workout_id, name)
  select 'physique', d::date, w.id, w.name
    from generate_series(v_start::timestamp, p_today::timestamp, interval '1 day') d
    join weekly_plan wp on wp.user_id = auth.uid() and wp.weekday = extract(isodow from d)::int - 1
    join workouts w on w.id = wp.workout_id and w.user_id = wp.user_id
   where not exists (select 1 from scheduled_sessions s
                      where s.user_id = auth.uid() and s.system = 'physique' and s.session_date = d::date);
  update scheduled_sessions set status = 'skipped'
   where user_id = auth.uid() and system = 'physique' and session_date < p_today and status = 'scheduled';
end $$;

-- 2. Save a finished (completed / partial / cancelled) workout atomically and idempotently.
--    client_id is generated on the device, so a retry after a network failure can never create a duplicate.
--    Returns { session_id, duplicate, prs: [{name, type, value, previous}] }.
create function public.save_workout_session(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_cid uuid := (p->>'client_id')::uuid; v_status session_status := (p->>'status')::session_status;
  v_sid uuid; v_eid uuid; v_setid uuid; v_wid uuid; v_sched uuid; v_date date := nullif(p->>'scheduled_date', '')::date;
  v_local date := coalesce(nullif(p->>'local_date', '')::date, current_date);
  e jsonb; s jsonb; v_type measurement_type; v_prior numeric; v_best numeric; v_best_set uuid; v_prs jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'Not signed in.'; end if;
  if v_status not in ('completed', 'partial', 'cancelled') then raise exception 'Invalid session status.'; end if;
  select id into v_sid from workout_sessions where user_id = v_uid and client_id = v_cid;
  if v_sid is not null then return jsonb_build_object('session_id', v_sid, 'duplicate', true, 'prs', '[]'::jsonb); end if;

  select id into v_wid from workouts where user_id = v_uid and id = nullif(p->>'workout_id', '')::uuid;   -- null if deleted meanwhile
  if v_date is not null then
    select id into v_sched from scheduled_sessions where user_id = v_uid and system = 'physique' and session_date = v_date;
    if v_sched is null then
      insert into scheduled_sessions (system, session_date, workout_id, name) values ('physique', v_date, v_wid, p->>'name') returning id into v_sched;
    end if;
    update scheduled_sessions set status = v_status
     where id = v_sched and user_id = v_uid and (status in ('scheduled', 'skipped') or v_status = 'completed');
  end if;

  insert into workout_sessions (client_id, scheduled_session_id, system, name, started_at, ended_at, active_seconds, status, notes)
  values (v_cid, v_sched, 'physique', p->>'name', (p->>'started_at')::timestamptz, (p->>'ended_at')::timestamptz,
          (p->>'active_seconds')::int, v_status, nullif(p->>'notes', '')) returning id into v_sid;

  for e in select * from jsonb_array_elements(coalesce(p->'exercises', '[]'::jsonb)) loop
    v_type := (e->>'type')::measurement_type;
    -- best earlier recorded performance of the same exercise (same name, same measurement type), before this session is added
    select max(st.actual) into v_prior from session_sets st
      join session_exercises se on se.id = st.session_exercise_id and se.user_id = st.user_id
     where st.user_id = v_uid and se.measurement_type = v_type and lower(se.name) = lower(e->>'name') and st.completed and st.actual is not null;
    insert into session_exercises (session_id, position, name, measurement_type, status, rest_seconds, notes)
    values (v_sid, (e->>'position')::int, e->>'name', v_type, e->>'status', nullif(e->>'rest', '')::int, nullif(e->>'notes', ''))
    returning id into v_eid;
    v_best := null; v_best_set := null;
    for s in select * from jsonb_array_elements(coalesce(e->'sets', '[]'::jsonb)) loop
      insert into session_sets (session_exercise_id, set_number, target, actual, completed, edited)
      values (v_eid, (s->>'n')::int, nullif(s->>'target', '')::numeric, nullif(s->>'actual', '')::numeric,
              coalesce((s->>'completed')::boolean, false), coalesce((s->>'edited')::boolean, false)) returning id into v_setid;
      if coalesce((s->>'completed')::boolean, false) and nullif(s->>'actual', '') is not null
         and (v_best is null or (s->>'actual')::numeric > v_best) then v_best := (s->>'actual')::numeric; v_best_set := v_setid; end if;
    end loop;
    -- a record needs an earlier performance to beat; first-ever performances are a baseline, not a record. Custom units have no known direction.
    if v_type <> 'custom' and v_prior is not null and v_best is not null and v_best > v_prior then
      insert into personal_records (system, subject_name, measurement_type, value, achieved_on, source_set_id)
      values ('physique', e->>'name', v_type, v_best, v_local, v_best_set);
      v_prs := v_prs || jsonb_build_array(jsonb_build_object('name', e->>'name', 'type', v_type, 'value', v_best, 'previous', v_prior));
    end if;
  end loop;

  delete from active_sessions where user_id = v_uid and system = 'physique';
  return jsonb_build_object('session_id', v_sid, 'duplicate', false, 'prs', v_prs);
end $$;

-- 3. Previous performance: the most recent session with recorded actuals for the same exercise name AND measurement type, plus the best single set.
--    p_items = [{ "name": "...", "mtype": "reps" }]. Returns [{ name, mtype, prev: { date, sets: [numbers] } | null, best: number | null }].
create function public.exercise_prior(p_items jsonb) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'mtype', i.mtype, 'prev', r.prev, 'best', r.best)), '[]'::jsonb)
  from jsonb_to_recordset(p_items) as i(name text, mtype text)
  left join lateral (
    select
      (select jsonb_build_object('date', ws.started_at, 'sets',
          (select jsonb_agg(st.actual order by st.set_number) from session_sets st
            where st.session_exercise_id = se.id and st.user_id = se.user_id and st.completed and st.actual is not null))
         from session_exercises se join workout_sessions ws on ws.id = se.session_id and ws.user_id = se.user_id
        where se.user_id = auth.uid() and se.measurement_type = i.mtype::measurement_type and lower(se.name) = lower(i.name)
          and exists (select 1 from session_sets x where x.session_exercise_id = se.id and x.user_id = se.user_id and x.completed and x.actual is not null)
        order by ws.started_at desc limit 1) as prev,
      (select max(st.actual) from session_sets st join session_exercises se on se.id = st.session_exercise_id and se.user_id = st.user_id
        where st.user_id = auth.uid() and se.measurement_type = i.mtype::measurement_type and lower(se.name) = lower(i.name) and st.completed and st.actual is not null) as best
  ) r on true;
$$;

revoke execute on function public.materialize_physique(date) from public, anon;
revoke execute on function public.save_workout_session(jsonb) from public, anon;
revoke execute on function public.exercise_prior(jsonb) from public, anon;
grant execute on function public.materialize_physique(date) to authenticated;
grant execute on function public.save_workout_session(jsonb) to authenticated;
grant execute on function public.exercise_prior(jsonb) to authenticated;
notify pgrst, 'reload schema';
