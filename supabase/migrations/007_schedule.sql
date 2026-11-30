-- CALIX Phase 6: Schedule. Run ONCE in the Supabase SQL Editor, after 001 to 006.
-- Rescheduling never touches the weekly routine unless the user explicitly chooses "update my routine".
-- One-time changes are stored as OVERRIDES for future dates; dated sessions (rows) still exist only up to today (approved rule).
-- Every new table has Row Level Security (enabled and forced), and every new table and function has explicit grants.

-- 1. One-time schedule overrides for a single date and system ('physique' or 'skill').
--    kind 'rest'    = this date has no session (the weekly routine's session was moved away, this date only)
--    kind 'session' = this date has the session below (moved here, this date only); moved_from = the date it was originally planned for
create table public.schedule_overrides (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system session_system not null,
  session_date date not null,
  kind text not null check (kind in ('rest', 'session')),
  workout_id uuid, skill_template_id uuid, name text, moved_from date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, system, session_date),
  check ((kind = 'rest' and workout_id is null and skill_template_id is null) or (kind = 'session' and (workout_id is not null) <> (skill_template_id is not null))),
  check ((system = 'physique' and skill_template_id is null) or (system = 'skill' and workout_id is null)),
  foreign key (workout_id, user_id) references public.workouts(id, user_id) on delete cascade,
  foreign key (skill_template_id, user_id) references public.skill_session_templates(id, user_id) on delete cascade);

-- 2. Remembers how far dated sessions have been created, so a moved-away session is never re-created from the routine.
create table public.schedule_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system session_system not null, materialized_through date not null,
  primary key (user_id, system));

do $$ declare t text; begin
  foreach t in array array['schedule_overrides', 'schedule_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy "own select" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "own insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;
create trigger set_updated_at before update on public.schedule_overrides for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.schedule_overrides, public.schedule_state to authenticated;
revoke all on public.schedule_overrides, public.schedule_state from anon;

-- 3. Dated sessions are still created lazily up to today, now honouring overrides:
--    a 'session' override becomes that day's session (remembering where it was moved from); a 'rest' override means no session.
--    Yesterday is the marker, so TODAY is always re-checked (a routine edit made today still shows today) but past days never are.
create or replace function public.materialize_physique(p_today date) returns void
language plpgsql security invoker set search_path = public as $$
declare v_start date;
begin
  select coalesce((select materialized_through + 1 from schedule_state where user_id = auth.uid() and system = 'physique'),
                  (select max(session_date) + 1 from scheduled_sessions where user_id = auth.uid() and system = 'physique' and session_date <= p_today),
                  p_today) into v_start;
  v_start := greatest(v_start, p_today - 60);
  insert into scheduled_sessions (system, session_date, workout_id, name, rescheduled_from)
  select 'physique', d::date, coalesce(o.workout_id, w.id), coalesce(o.name, w.name), o.moved_from
    from generate_series(v_start::timestamp, p_today::timestamp, interval '1 day') d
    left join schedule_overrides o on o.user_id = auth.uid() and o.system = 'physique' and o.session_date = d::date
    left join weekly_plan wp on wp.user_id = auth.uid() and wp.weekday = extract(isodow from d)::int - 1
    left join workouts w on w.id = wp.workout_id and w.user_id = wp.user_id
   where not exists (select 1 from scheduled_sessions s where s.user_id = auth.uid() and s.system = 'physique' and s.session_date = d::date)
     and case when o.session_date is not null then o.kind = 'session' else w.id is not null end;
  delete from schedule_overrides where user_id = auth.uid() and system = 'physique' and session_date < p_today;
  update scheduled_sessions set status = 'skipped'
   where user_id = auth.uid() and system = 'physique' and session_date < p_today and status = 'scheduled';
  insert into schedule_state (user_id, system, materialized_through) values (auth.uid(), 'physique', p_today - 1)
  on conflict (user_id, system) do update set materialized_through = greatest(schedule_state.materialized_through, excluded.materialized_through);
end $$;

create or replace function public.materialize_skill(p_today date) returns void
language plpgsql security invoker set search_path = public as $$
declare v_start date;
begin
  select coalesce((select materialized_through + 1 from schedule_state where user_id = auth.uid() and system = 'skill'),
                  (select max(session_date) + 1 from scheduled_sessions where user_id = auth.uid() and system = 'skill' and session_date <= p_today),
                  p_today) into v_start;
  v_start := greatest(v_start, p_today - 60);
  insert into scheduled_sessions (system, session_date, skill_template_id, name, rescheduled_from)
  select 'skill', d::date, coalesce(o.skill_template_id, t.id), coalesce(o.name, t.name), o.moved_from
    from generate_series(v_start::timestamp, p_today::timestamp, interval '1 day') d
    left join schedule_overrides o on o.user_id = auth.uid() and o.system = 'skill' and o.session_date = d::date
    left join skill_weekly_plan wp on wp.user_id = auth.uid() and wp.weekday = extract(isodow from d)::int - 1
    left join skill_session_templates t on t.id = wp.template_id and t.user_id = wp.user_id
   where not exists (select 1 from scheduled_sessions s where s.user_id = auth.uid() and s.system = 'skill' and s.session_date = d::date)
     and case when o.session_date is not null then o.kind = 'session' else t.id is not null end;
  delete from schedule_overrides where user_id = auth.uid() and system = 'skill' and session_date < p_today;
  update scheduled_sessions set status = 'skipped'
   where user_id = auth.uid() and system = 'skill' and session_date < p_today and status = 'scheduled';
  insert into schedule_state (user_id, system, materialized_through) values (auth.uid(), 'skill', p_today - 1)
  on conflict (user_id, system) do update set materialized_through = greatest(schedule_state.materialized_through, excluded.materialized_through);
end $$;

-- 4. What is on one date: a saved row, an override, the weekly routine's session, or nothing.
create function public.schedule_template(p_system session_system, p_date date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_ref uuid; v_name text; wd int := extract(isodow from p_date)::int - 1;
begin
  if p_system = 'physique' then
    select w.id, w.name into v_ref, v_name from weekly_plan wp join workouts w on w.id = wp.workout_id and w.user_id = wp.user_id where wp.user_id = auth.uid() and wp.weekday = wd;
  else
    select t.id, t.name into v_ref, v_name from skill_weekly_plan wp join skill_session_templates t on t.id = wp.template_id and t.user_id = wp.user_id where wp.user_id = auth.uid() and wp.weekday = wd;
  end if;
  return case when v_ref is null then null else jsonb_build_object('ref', v_ref, 'name', v_name) end;
end $$;

create function public.schedule_slot(p_system session_system, p_date date, p_today date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare r scheduled_sessions%rowtype; o schedule_overrides%rowtype; t jsonb;
begin
  select * into r from scheduled_sessions where user_id = auth.uid() and system = p_system and session_date = p_date;
  if found then
    return jsonb_build_object('kind', 'row', 'status', r.status, 'name', r.name, 'ref', coalesce(r.workout_id, r.skill_template_id), 'row_id', r.id, 'moved_from', r.rescheduled_from);
  end if;
  select * into o from schedule_overrides where user_id = auth.uid() and system = p_system and session_date = p_date;
  if found then
    if o.kind = 'rest' then return jsonb_build_object('kind', 'rest', 'status', null, 'overridden', true); end if;
    return jsonb_build_object('kind', 'override', 'status', 'scheduled', 'name', o.name, 'ref', coalesce(o.workout_id, o.skill_template_id), 'moved_from', o.moved_from);
  end if;
  if p_date >= p_today then
    t := schedule_template(p_system, p_date);
    if t is not null then return jsonb_build_object('kind', 'template', 'status', 'scheduled', 'name', t->>'name', 'ref', t->>'ref'); end if;
  end if;
  return jsonb_build_object('kind', 'rest', 'status', null);
end $$;

-- 5. The 7 days of one Monday-to-Sunday week, for one system. movable = may be moved or swapped. locked = a workout is in progress that day.
create function public.schedule_week(p_system session_system, p_start date, p_today date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare i int; d date; s jsonb; v_out jsonb := '[]'::jsonb; v_lock boolean; k text; st text;
begin
  if auth.uid() is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  if extract(isodow from p_start) <> 1 then raise exception 'A week starts on a Monday.' using errcode = '22023'; end if;
  for i in 0..6 loop
    d := p_start + i; s := schedule_slot(p_system, d, p_today); k := s->>'kind'; st := s->>'status';
    v_lock := exists (select 1 from active_sessions a where a.user_id = auth.uid() and a.system = p_system and a.state->>'scheduledDate' = d::text);
    s := s || jsonb_build_object('date', d, 'locked', v_lock,
           'movable', (not v_lock) and (k in ('template', 'override') or (k = 'row' and st in ('scheduled', 'skipped'))));
    v_out := v_out || jsonb_build_array(s);
  end loop;
  return v_out;
end $$;

-- 6. Apply a one-time change to several days of ONE week, atomically. The caller (the app) decides what moves where; this function is the safety net:
--    * all dates in the same Monday-Sunday week;  * finished sessions (completed, partial, cancelled) are never touched;
--    * nothing is placed on a day that has passed;  * a workout in progress is never moved;
--    * the set of sessions before and after is identical, so nothing can vanish or be duplicated.
--    p_changes = [{ date, kind: 'session'|'rest', ref, name, moved_from }]. p_permanent (a swap of exactly two days) also swaps those two weekdays in the weekly routine.
create function public.apply_schedule_changes(p_system session_system, p_today date, p_changes jsonb, p_permanent boolean default false) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_uid uuid := auth.uid(); c jsonb; d date; v_week date; v_dates date[] := '{}'; v_before text[] := '{}'; v_after text[] := '{}';
  slot jsonb; k text; st text; v_ref uuid; w1 int; w2 int; a uuid; b uuid; o schedule_overrides%rowtype; t jsonb;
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
        insert into scheduled_sessions (system, session_date, workout_id, skill_template_id, name, rescheduled_from)
        values (p_system, d, case when p_system = 'physique' then v_ref end, case when p_system = 'skill' then v_ref end, c->>'name', nullif(c->>'moved_from', '')::date);
      else
        insert into schedule_overrides (system, session_date, kind, workout_id, skill_template_id, name, moved_from)
        values (p_system, d, 'session', case when p_system = 'physique' then v_ref end, case when p_system = 'skill' then v_ref end, c->>'name', nullif(c->>'moved_from', '')::date);
      end if;
    elsif d >= p_today then
      insert into schedule_overrides (system, session_date, kind) values (p_system, d, 'rest');       -- stops the routine re-creating the moved-away session
    end if;
  end loop;

  if p_permanent then
    if cardinality(v_dates) <> 2 then raise exception 'Updating the routine needs exactly two days (a move or a swap).' using errcode = '22023'; end if;
    w1 := extract(isodow from v_dates[1])::int - 1; w2 := extract(isodow from v_dates[2])::int - 1;
    if p_system = 'physique' then
      select workout_id into a from weekly_plan where user_id = v_uid and weekday = w1;
      select workout_id into b from weekly_plan where user_id = v_uid and weekday = w2;
      update weekly_plan set workout_id = b, updated_at = now() where user_id = v_uid and weekday = w1;
      update weekly_plan set workout_id = a, updated_at = now() where user_id = v_uid and weekday = w2;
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
    if (o.kind = 'rest' and t is null) or (o.kind = 'session' and (o.moved_from is null or p_permanent) and t is not null and (t->>'ref')::uuid = coalesce(o.workout_id, o.skill_template_id)) then
      delete from schedule_overrides where user_id = v_uid and system = p_system and session_date = o.session_date;
    end if;
  end loop;
end $$;

revoke execute on function public.schedule_template(session_system, date), public.schedule_slot(session_system, date, date), public.schedule_week(session_system, date, date),
  public.apply_schedule_changes(session_system, date, jsonb, boolean), public.materialize_physique(date), public.materialize_skill(date) from public, anon;
grant execute on function public.schedule_template(session_system, date), public.schedule_slot(session_system, date, date), public.schedule_week(session_system, date, date),
  public.apply_schedule_changes(session_system, date, jsonb, boolean), public.materialize_physique(date), public.materialize_skill(date) to authenticated;
notify pgrst, 'reload schema';
