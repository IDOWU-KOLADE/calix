-- CALIX migration 009 (Phase 8): reminders (Web Push) server side, account deletion, indexes.
-- Additive and RE-RUNNABLE. Needs 001-008 (verified live: 25 tables, 17 functions).
-- Run once in the Supabase SQL Editor (New query, paste everything, Run). Running it twice is harmless.
-- NOTE: written without a PostgreSQL available to the author; tests/db_phase8.sql must be run before trusting it beyond reading.

-- 1. Reminder log: one row per reminder actually handed out. The unique key is what prevents duplicates. ----------------------------------
create table if not exists public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system public.session_system not null,
  kind text not null check (kind in ('daily','upcoming','missed','rest','completed','rescheduled')),
  dedupe_key text not null,
  local_day date not null,
  sent_at timestamptz not null default now(),
  unique (user_id, system, kind, dedupe_key));
create index if not exists notification_log_user_day on public.notification_log (user_id, local_day);
alter table public.notification_log enable row level security;
alter table public.notification_log force row level security;
drop policy if exists "own select" on public.notification_log;
create policy "own select" on public.notification_log for select to authenticated using (user_id = (select auth.uid()));
-- The app only reads this table (the server function below writes it). No insert/update/delete policy or grant for users.
grant select on public.notification_log to authenticated;
revoke all on public.notification_log from anon;

create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

-- 2. Helpers (internal: only the server role may call them) ----------------------------------------------------------------------------------
create or replace function public.push_minutes(p_text text, p_default int) returns int
language sql immutable set search_path = '' as $$
  select case when p_text ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
              then split_part(p_text, ':', 1)::int * 60 + split_part(p_text, ':', 2)::int
              else p_default end $$;

-- What one day holds for one user and system (like schedule_slot, but for an explicit user so the server can look at every account).
-- p_past = true lets the weekly template answer for a day that has already passed and has no row (used for "missed").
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
      select w.name into v_name from public.weekly_plan wp join public.workouts w on w.id = wp.workout_id and w.user_id = wp.user_id
        where wp.user_id = p_user and wp.weekday = wd;
    else
      select t.name into v_name from public.skill_weekly_plan wp join public.skill_session_templates t on t.id = wp.template_id and t.user_id = wp.user_id
        where wp.user_id = p_user and wp.weekday = wd;
    end if;
    if v_name is not null then return jsonb_build_object('kind', 'session', 'status', 'scheduled', 'name', v_name); end if;
  end if;
  return jsonb_build_object('kind', 'rest');
end $$;

-- 3. push_due: who should get which reminder right now. Called every few minutes by the send-reminders Edge Function (server role only). ----
-- Rules: a user needs reminders switched on for that system AND at least one push subscription. Times are the user's LOCAL time
-- (profiles.timezone, set from the device). A reminder is due from its chosen time until two hours later (so a late scheduler run still
-- delivers, but an old reminder is never sent). Each reminder is claimed in notification_log first: two overlapping runs cannot both send it.
-- Reminders always read the CURRENT schedule (including one-time moves), so a changed schedule can never leave an outdated reminder behind.
create or replace function public.push_due(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s record; v_tz text; v_local timestamp; v_day date; v_min int; v_max int; v_cap_used int; v_out jsonb := '[]'::jsonb; v_subs jsonb;
  v_sound boolean; v_vib boolean; v_cfg jsonb; v_slot jsonb; v_t int; v_ins uuid; v_title text; v_body text; v_url text; v_sys text;
  v_names text; v_key text; w record; v_done boolean;
begin
  delete from public.notification_log where local_day < (p_now at time zone 'UTC')::date - 60;
  for s in
    select ns.user_id, ns.system, ns.settings, p.timezone
    from public.notification_settings ns join public.profiles p on p.id = ns.user_id
    where coalesce((ns.settings->>'enabled')::boolean, false)
      and exists (select 1 from public.push_subscriptions ps where ps.user_id = ns.user_id)
  loop
    v_sys := s.system::text; v_cfg := s.settings;
    v_tz := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = s.timezone) then s.timezone else 'UTC' end;
    v_local := p_now at time zone v_tz; v_day := v_local::date; v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
    v_max := least(greatest(coalesce((v_cfg->>'max_per_day')::int, 3), 1), 6);
    v_sound := coalesce((v_cfg->>'sound')::boolean, true); v_vib := coalesce((v_cfg->>'vibrate')::boolean, true);
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::jsonb) into v_subs
      from public.push_subscriptions ps where ps.user_id = s.user_id;
    select count(*)::int into v_cap_used from public.notification_log l
      where l.user_id = s.user_id and l.local_day = v_day and l.kind in ('daily','upcoming','missed','rest');
    v_url := '/';

    -- daily: today's session, at the chosen time, unless it is already done
    if coalesce((v_cfg->'daily'->>'on')::boolean, false) and v_cap_used < v_max then
      v_t := public.push_minutes(v_cfg->'daily'->>'time', 480);
      if v_min >= v_t and v_min < v_t + 120 then
        v_slot := public.push_slot(s.user_id, s.system, v_day, v_day, false);
        if v_slot->>'kind' in ('session', 'row') and coalesce(v_slot->>'status', 'scheduled') in ('scheduled', 'in_progress') then
          v_title := case when v_sys = 'skill' then 'Skill session today' else 'Workout today' end;
          v_body := (v_slot->>'name') || ' is planned for today.';
          insert into public.notification_log (user_id, system, kind, dedupe_key, local_day) values (s.user_id, s.system, 'daily', v_day::text, v_day)
            on conflict do nothing returning id into v_ins;
          if v_ins is not null then
            v_out := v_out || jsonb_build_array(jsonb_build_object('user_id', s.user_id, 'system', v_sys, 'kind', 'daily', 'title', v_title, 'body', v_body,
              'url', v_url, 'tag', 'calix-daily-' || v_sys, 'sound', v_sound, 'vibrate', v_vib, 'subs', v_subs));
            v_cap_used := v_cap_used + 1; v_ins := null;
          end if;
        end if;
      end if;
    end if;

    -- upcoming: tomorrow's session, the evening before
    if coalesce((v_cfg->'upcoming'->>'on')::boolean, false) and v_cap_used < v_max then
      v_t := public.push_minutes(v_cfg->'upcoming'->>'time', 1200);
      if v_min >= v_t and v_min < v_t + 120 then
        v_slot := public.push_slot(s.user_id, s.system, v_day + 1, v_day, false);
        if v_slot->>'kind' in ('session', 'row') then
          v_title := case when v_sys = 'skill' then 'Skill session tomorrow' else 'Workout tomorrow' end;
          v_body := (v_slot->>'name') || ' is planned for tomorrow.';
          insert into public.notification_log (user_id, system, kind, dedupe_key, local_day) values (s.user_id, s.system, 'upcoming', (v_day + 1)::text, v_day)
            on conflict do nothing returning id into v_ins;
          if v_ins is not null then
            v_out := v_out || jsonb_build_array(jsonb_build_object('user_id', s.user_id, 'system', v_sys, 'kind', 'upcoming', 'title', v_title, 'body', v_body,
              'url', v_url, 'tag', 'calix-upcoming-' || v_sys, 'sound', v_sound, 'vibrate', v_vib, 'subs', v_subs));
            v_cap_used := v_cap_used + 1; v_ins := null;
          end if;
        end if;
      end if;
    end if;

    -- missed: yesterday had a planned session and nothing finished or started for it
    if coalesce((v_cfg->'missed'->>'on')::boolean, false) and v_cap_used < v_max then
      v_t := public.push_minutes(v_cfg->'missed'->>'time', 540);
      if v_min >= v_t and v_min < v_t + 120 then
        v_slot := public.push_slot(s.user_id, s.system, v_day - 1, v_day, true);
        select exists (select 1 from public.workout_sessions ws where ws.user_id = s.user_id and ws.system = s.system
                         and (ws.started_at at time zone v_tz)::date = v_day - 1 and ws.status::text in ('completed', 'partial', 'cancelled')) into v_done;
        if v_slot->>'kind' in ('session', 'row') and coalesce(v_slot->>'status', 'scheduled') in ('scheduled', 'skipped') and not v_done then
          v_title := case when v_sys = 'skill' then 'Skill session missed' else 'Workout missed' end;
          v_body := 'Yesterday’s ' || (v_slot->>'name') || ' wasn’t done. You can move it in Schedule while the week is still running.';
          insert into public.notification_log (user_id, system, kind, dedupe_key, local_day) values (s.user_id, s.system, 'missed', (v_day - 1)::text, v_day)
            on conflict do nothing returning id into v_ins;
          if v_ins is not null then
            v_out := v_out || jsonb_build_array(jsonb_build_object('user_id', s.user_id, 'system', v_sys, 'kind', 'missed', 'title', v_title, 'body', v_body,
              'url', '/schedule', 'tag', 'calix-missed-' || v_sys, 'sound', v_sound, 'vibrate', v_vib, 'subs', v_subs));
            v_cap_used := v_cap_used + 1; v_ins := null;
          end if;
        end if;
      end if;
    end if;

    -- rest day (physique only): today is a rest day
    if v_sys = 'physique' and coalesce((v_cfg->'rest'->>'on')::boolean, false) and v_cap_used < v_max then
      v_t := public.push_minutes(v_cfg->'rest'->>'time', 540);
      if v_min >= v_t and v_min < v_t + 120 and exists (select 1 from public.weekly_plan wp where wp.user_id = s.user_id) then
        v_slot := public.push_slot(s.user_id, s.system, v_day, v_day, false);
        if v_slot->>'kind' = 'rest' then
          insert into public.notification_log (user_id, system, kind, dedupe_key, local_day) values (s.user_id, s.system, 'rest', v_day::text, v_day)
            on conflict do nothing returning id into v_ins;
          if v_ins is not null then
            v_out := v_out || jsonb_build_array(jsonb_build_object('user_id', s.user_id, 'system', v_sys, 'kind', 'rest', 'title', 'Rest day',
              'body', 'No workout planned today. Recover well.', 'url', v_url, 'tag', 'calix-rest', 'sound', v_sound, 'vibrate', v_vib, 'subs', v_subs));
            v_cap_used := v_cap_used + 1; v_ins := null;
          end if;
        end if;
      end if;
    end if;

    -- completion confirmation: a session of this system reached the account in the last 20 minutes (works for offline saves too)
    if coalesce((v_cfg->'completed'->>'on')::boolean, false) then
      for w in select ws.id, ws.name from public.workout_sessions ws
                 where ws.user_id = s.user_id and ws.system = s.system and ws.status::text = 'completed' and ws.created_at > p_now - interval '20 minutes' and ws.created_at <= p_now
                 order by ws.created_at limit 3
      loop
        insert into public.notification_log (user_id, system, kind, dedupe_key, local_day) values (s.user_id, s.system, 'completed', w.id::text, v_day)
          on conflict do nothing returning id into v_ins;
        if v_ins is not null then
          v_out := v_out || jsonb_build_array(jsonb_build_object('user_id', s.user_id, 'system', v_sys, 'kind', 'completed', 'title', 'Workout saved',
            'body', w.name || ' is saved to your account.', 'url', '/history', 'tag', 'calix-done-' || w.id::text, 'sound', v_sound, 'vibrate', v_vib, 'subs', v_subs));
          v_ins := null;
        end if;
      end loop;
    end if;

    -- rescheduled: one-time moves made in the last 20 minutes, combined into ONE notification per run
    if coalesce((v_cfg->'rescheduled'->>'on')::boolean, false) then
      select string_agg(o.name || ' → ' || to_char(o.session_date, 'FMDay'), ', ' order by o.session_date), max(extract(epoch from o.updated_at))::bigint::text
        into v_names, v_key
        from public.schedule_overrides o
        where o.user_id = s.user_id and o.system = s.system and o.kind::text = 'session' and o.moved_from is not null
          and o.session_date >= v_day and o.updated_at > p_now - interval '20 minutes' and o.updated_at <= p_now;
      if v_names is not null then
        insert into public.notification_log (user_id, system, kind, dedupe_key, local_day) values (s.user_id, s.system, 'rescheduled', v_key, v_day)
          on conflict do nothing returning id into v_ins;
        if v_ins is not null then
          v_out := v_out || jsonb_build_array(jsonb_build_object('user_id', s.user_id, 'system', v_sys, 'kind', 'rescheduled', 'title', 'Schedule changed',
            'body', v_names, 'url', '/schedule', 'tag', 'calix-moved-' || v_sys, 'sound', v_sound, 'vibrate', v_vib, 'subs', v_subs));
          v_ins := null;
        end if;
      end if;
    end if;
  end loop;
  return v_out;
end $$;

-- The Edge Function reports subscriptions that the push service says are gone (HTTP 404/410); this removes them.
create or replace function public.push_drop_subscriptions(p_endpoints text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics n = row_count;
  return n;
end $$;

-- 4. Account deletion (called by the signed-in user; the app removes the avatar FILES first because deleting rows never deletes Storage files).
-- Deleting the auth user cascades to every table (they all reference auth.users on delete cascade), including session_corrections.
-- This is the ONLY function the app can call that deletes an auth user, and it can only ever delete the caller's own account.
create or replace function public.delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not signed in.' using errcode = '28000'; end if;
  if p_confirm is distinct from 'DELETE' then raise exception 'Confirmation text is wrong.' using errcode = '22023'; end if;
  delete from auth.users where id = v_uid;
end $$;

-- 5. Grants -------------------------------------------------------------------------------------------------------------------------------
revoke execute on function public.push_minutes(text, int) from public, anon, authenticated;
revoke execute on function public.push_slot(uuid, public.session_system, date, date, boolean) from public, anon, authenticated;
revoke execute on function public.push_due(timestamptz) from public, anon, authenticated;
revoke execute on function public.push_drop_subscriptions(text[]) from public, anon, authenticated;
revoke execute on function public.delete_my_account(text) from public, anon;
grant  execute on function public.push_due(timestamptz) to service_role;
grant  execute on function public.push_drop_subscriptions(text[]) to service_role;
grant  execute on function public.delete_my_account(text) to authenticated;
-- Trigger functions from 001 were executable by everyone (found by tests/audit_rls.sql). Triggers still fire; direct calls are now refused.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
notify pgrst, 'reload schema';
