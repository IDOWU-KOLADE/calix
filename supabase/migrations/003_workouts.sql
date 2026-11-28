-- Phase 3: atomic workout save. Replaces a workout's exercises and per-set targets in one transaction.
-- security invoker: Row Level Security still applies, so a user can only write their own workouts.
create function public.save_workout(p_id uuid, p_name text, p_notes text, p_exercises jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare uid uuid := auth.uid(); ex jsonb; eid uuid; pos int := 0; i int; t jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if nullif(btrim(p_name), '') is null or char_length(btrim(p_name)) > 60 then
    raise exception 'workout name must be 1 to 60 characters' using errcode = '22023'; end if;
  if jsonb_typeof(p_exercises) <> 'array' or jsonb_array_length(p_exercises) > 40 then
    raise exception 'exercises must be an array of at most 40' using errcode = '22023'; end if;
  insert into workouts(id, user_id, name, notes) values (p_id, uid, btrim(p_name), nullif(p_notes, ''))
    on conflict (id) do update set name = excluded.name, notes = excluded.notes, archived = false;
  delete from workout_exercises where workout_id = p_id and user_id = uid;   -- cascades to set targets
  for ex in select * from jsonb_array_elements(p_exercises) loop
    pos := pos + 1;
    if jsonb_typeof(ex->'sets') <> 'array' or jsonb_array_length(ex->'sets') not between 1 and 30 then
      raise exception 'each exercise needs 1 to 30 sets' using errcode = '22023'; end if;
    insert into workout_exercises(user_id, workout_id, position, name, measurement_type, rest_seconds, notes)
      values (uid, p_id, pos, btrim(ex->>'name'), (ex->>'type')::measurement_type, nullif(ex->>'rest','')::int, nullif(ex->>'notes',''))
      returning id into eid;
    i := 0;
    for t in select * from jsonb_array_elements(ex->'sets') loop
      i := i + 1;
      insert into exercise_set_targets(user_id, exercise_id, set_number, target) values (uid, eid, i, (t #>> '{}')::numeric);
    end loop;
  end loop;
end $$;
revoke execute on function public.save_workout(uuid, text, text, jsonb) from public, anon;
grant  execute on function public.save_workout(uuid, text, text, jsonb) to authenticated;
