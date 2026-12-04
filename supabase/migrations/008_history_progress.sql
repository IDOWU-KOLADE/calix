-- CALIX migration 008 (Phase 7): history corrections, record recompute, indexes.
-- Additive and RE-RUNNABLE. Verified against the live project state: 001-007 applied (24 tables, 15 functions).
-- Run once in the Supabase SQL Editor (New query, paste everything, Run). Running it twice is harmless.

-- 1. Indexes for History and Progress queries (none existed beyond keys) ---------------------------------------------------------------
create index if not exists workout_sessions_user_started on public.workout_sessions (user_id, started_at desc);
create index if not exists session_exercises_session   on public.session_exercises (session_id, user_id);
create index if not exists session_exercises_user_name on public.session_exercises (user_id, lower(name));
create index if not exists scheduled_sessions_user_date on public.scheduled_sessions (user_id, session_date);
create index if not exists personal_records_subject    on public.personal_records (user_id, system, subject_name, achieved_on);
create index if not exists journal_entries_user_date   on public.journal_entries (user_id, entry_date desc);
create index if not exists body_measurements_user_kind on public.body_measurements (user_id, kind, measured_on);
create index if not exists milestones_user_date        on public.milestones (user_id, achieved_on desc);

-- 2. Correction trail: every change to a finished session is recorded with the ORIGINAL value (history stays traceable) --------------------
create table if not exists public.session_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid not null,
  exercise_name text, set_number int,
  field text not null check (field in ('actual','completed','set_note','exercise_notes','session_notes')),
  old_value text, new_value text,
  corrected_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.workout_sessions(id, user_id) on delete cascade);
create index if not exists session_corrections_session on public.session_corrections (user_id, session_id, corrected_at);
alter table public.session_corrections enable row level security;
alter table public.session_corrections force row level security;
drop policy if exists "own select" on public.session_corrections;
drop policy if exists "own insert" on public.session_corrections;
create policy "own select" on public.session_corrections for select to authenticated using (user_id = (select auth.uid()));
create policy "own insert" on public.session_corrections for insert to authenticated with check (user_id = (select auth.uid()));
-- the trail is append-only for the app: no update, no delete (it disappears only with the account, by cascade)
grant select, insert on public.session_corrections to authenticated;
revoke all on public.session_corrections from anon;

-- 3. Record recompute for one subject (same rules as save_workout_session) ----------------------------------------------------------------
-- Walk the subject's sessions in date order. Each exercise's best = highest completed numeric actual. The first is a baseline;
-- a record row is written each time a best is STRICTLY higher than everything before. Manual rows (is_manual) are never touched.
-- 'custom' never records. Subject = same system + measurement type + (drill id, or lower(name) + skill name), exactly as when saving.
create or replace function public.recompute_subject_records(p_sys session_system, p_type measurement_type, p_drill uuid, p_name text, p_skill text)
returns int language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); r record; v_run numeric := null; v_n int := 0; v_subject text; v_date date; v_keep jsonb := '{}'::jsonb;
begin
  if v_uid is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  if p_type = 'custom' then return 0; end if;
  -- remember when each automatic record was achieved so a recompute does not move dates
  select coalesce(jsonb_object_agg(source_set_id::text, achieved_on), '{}'::jsonb) into v_keep
    from personal_records where user_id = v_uid and system = p_sys and not is_manual and source_set_id is not null
     and measurement_type = p_type and lower(subject_name) = lower(case when coalesce(p_skill,'') <> '' then p_skill || ' · ' || p_name else p_name end);
  v_subject := case when coalesce(p_skill,'') <> '' then p_skill || ' · ' || p_name else p_name end;
  delete from personal_records where user_id = v_uid and system = p_sys and not is_manual and measurement_type = p_type and lower(subject_name) = lower(v_subject);
  for r in
    select b.set_id, b.best, b.sdate from (
      select distinct on (se.id) se.id as eid, st.id as set_id, st.actual as best,
             coalesce(sc.session_date, (ws.started_at at time zone 'UTC')::date) as sdate, ws.started_at, ws.created_at
        from session_exercises se
        join workout_sessions ws on ws.id = se.session_id and ws.user_id = se.user_id
        join session_sets st on st.session_exercise_id = se.id and st.user_id = se.user_id and st.completed and st.actual is not null
        left join scheduled_sessions sc on sc.id = ws.scheduled_session_id and sc.user_id = ws.user_id
       where se.user_id = v_uid and ws.system = p_sys and se.measurement_type = p_type
         and ((p_drill is not null and se.drill_ref = p_drill) or (lower(se.name) = lower(p_name) and coalesce(se.skill_name,'') = coalesce(p_skill,'')))
       order by se.id, st.actual desc, st.set_number) b
    order by b.started_at, b.created_at, b.eid
  loop
    if v_run is not null and r.best > v_run and not exists (select 1 from personal_records where user_id = v_uid and is_manual and source_set_id = r.set_id) then
      v_date := coalesce((v_keep->>(r.set_id::text))::date, r.sdate);
      insert into personal_records (system, subject_name, measurement_type, value, achieved_on, source_set_id) values (p_sys, v_subject, p_type, r.best, v_date, r.set_id);
      v_n := v_n + 1;
    end if;
    if v_run is null or r.best > v_run then v_run := r.best; end if;
  end loop;
  return v_n;
end $$;
revoke execute on function public.recompute_subject_records(session_system, measurement_type, uuid, text, text) from public, anon;
grant  execute on function public.recompute_subject_records(session_system, measurement_type, uuid, text, text) to authenticated;

-- 4. Limited editing of a finished session (atomic) ---------------------------------------------------------------------------------------
-- p = { session_id, notes?, exercises: [ { exercise_id, notes?, sets: [ { set_id, actual?, completed? } ] } ] }
-- Allowed: actual value, completed flag, notes. Never: date, name, status, order, targets, which exercises exist. Quick-mode sets (actual null) may be given numbers.
-- Each change writes the old and new value to session_corrections and flags the set edited; then records are recomputed for every affected subject.
create or replace function public.correct_session(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_uid uuid := auth.uid(); v_sid uuid := nullif(p->>'session_id','')::uuid; ws workout_sessions; e jsonb; s jsonb; se session_exercises; st session_sets;
  v_new numeric; v_done boolean; v_changes int := 0; v_notes text; v_seen jsonb := '[]'::jsonb; v_key text; q record; v_recs int := 0;
begin
  if v_uid is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  select * into ws from workout_sessions where id = v_sid and user_id = v_uid;
  if ws.id is null then raise exception 'That session was not found.' using errcode = 'P0002'; end if;
  if p ? 'notes' then
    v_notes := nullif(btrim(p->>'notes'), '');
    if v_notes is distinct from ws.notes then
      insert into session_corrections (session_id, field, old_value, new_value) values (ws.id, 'session_notes', ws.notes, v_notes);
      update workout_sessions set notes = v_notes where id = ws.id and user_id = v_uid; v_changes := v_changes + 1;
    end if;
  end if;
  for e in select * from jsonb_array_elements(coalesce(p->'exercises','[]'::jsonb)) loop
    select * into se from session_exercises where id = nullif(e->>'exercise_id','')::uuid and user_id = v_uid and session_id = ws.id;
    if se.id is null then raise exception 'An exercise does not belong to this session.' using errcode = '22023'; end if;
    if e ? 'notes' then
      v_notes := nullif(btrim(e->>'notes'), '');
      if v_notes is distinct from se.notes then
        insert into session_corrections (session_id, exercise_name, field, old_value, new_value) values (ws.id, se.name, 'exercise_notes', se.notes, v_notes);
        update session_exercises set notes = v_notes where id = se.id and user_id = v_uid; v_changes := v_changes + 1;
      end if;
    end if;
    for s in select * from jsonb_array_elements(coalesce(e->'sets','[]'::jsonb)) loop
      select * into st from session_sets where id = nullif(s->>'set_id','')::uuid and user_id = v_uid and session_exercise_id = se.id;
      if st.id is null then raise exception 'A set does not belong to this exercise.' using errcode = '22023'; end if;
      v_new := st.actual; v_done := st.completed;
      if s ? 'actual' then v_new := nullif(s->>'actual','')::numeric; if v_new is not null and v_new < 0 then raise exception 'Values cannot be negative.' using errcode = '22023'; end if; end if;
      if s ? 'completed' then v_done := (s->>'completed')::boolean; end if;
      if v_new is distinct from st.actual then
        insert into session_corrections (session_id, exercise_name, set_number, field, old_value, new_value) values (ws.id, se.name, st.set_number, 'actual', st.actual::text, v_new::text); v_changes := v_changes + 1; end if;
      if v_done is distinct from st.completed then
        insert into session_corrections (session_id, exercise_name, set_number, field, old_value, new_value) values (ws.id, se.name, st.set_number, 'completed', st.completed::text, v_done::text); v_changes := v_changes + 1; end if;
      if v_new is distinct from st.actual or v_done is distinct from st.completed then
        update session_sets set actual = v_new, completed = v_done, edited = true where id = st.id and user_id = v_uid;
        v_key := se.measurement_type::text || '|' || coalesce(se.drill_ref::text, '') || '|' || lower(se.name) || '|' || coalesce(se.skill_name, '');
        if not (v_seen ? v_key) then v_seen := v_seen || to_jsonb(v_key); end if;
      end if;
    end loop;
  end loop;
  -- recompute records for every subject whose sets changed (this session's exercises matching the touched keys)
  for q in select distinct se2.measurement_type, se2.drill_ref, se2.name, se2.skill_name from session_exercises se2
            where se2.user_id = v_uid and se2.session_id = ws.id
              and v_seen ? (se2.measurement_type::text || '|' || coalesce(se2.drill_ref::text, '') || '|' || lower(se2.name) || '|' || coalesce(se2.skill_name, ''))
  loop v_recs := v_recs + public.recompute_subject_records(ws.system, q.measurement_type, q.drill_ref, q.name, q.skill_name); end loop;
  return jsonb_build_object('changes', v_changes, 'records_rewritten', v_recs);
end $$;
revoke execute on function public.correct_session(jsonb) from public, anon;
grant  execute on function public.correct_session(jsonb) to authenticated;
