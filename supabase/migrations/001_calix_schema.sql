-- CALIX schema v1. Run once in the Supabase SQL Editor. (If you ran an earlier copy without the grants at the end, run 002_grants.sql instead.)
-- Every user-owned table has Row Level Security enabled AND forced, with policies scoped to auth.uid().
-- Child tables use composite foreign keys (id, user_id) so a row can never point at another user's parent row.

create type measurement_type as enum ('reps','hold_time','attempts','successful_attempts','distance','custom');
create type session_system   as enum ('physique','skill');
create type session_status   as enum ('scheduled','in_progress','completed','partial','cancelled','skipped');
create type unit_system      as enum ('metric','imperial');

create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- Profile and settings ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  theme text not null default 'dark' check (theme in ('dark','light','system')),
  unit_system unit_system not null default 'metric',
  rest_between_sets int not null default 90 check (rest_between_sets between 5 and 3600),
  rest_between_exercises int not null default 120 check (rest_between_exercises between 5 and 3600),
  sound_prefs jsonb not null default '{"rest_done":true,"hold_target":true,"workout_done":true}',
  vibration_prefs jsonb not null default '{"rest_done":true,"hold_target":true,"workout_done":true}',
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles(id) values (new.id) on conflict do nothing; return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- Physique routine templates (recurring; never rewritten by history) ----------
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  notes text, archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id));
create unique index workouts_user_name_uq on public.workouts (user_id, lower(name)) where not archived;

create table public.weekly_plan (            -- weekday 0 = Monday. workout_id NULL = rest day.
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  workout_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, weekday),
  foreign key (workout_id, user_id) references public.workouts(id, user_id) on delete set null (workout_id));

create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workout_id uuid not null, position int not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  measurement_type measurement_type not null default 'reps',
  rest_seconds int check (rest_seconds between 0 and 3600), notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (workout_id, user_id) references public.workouts(id, user_id) on delete cascade);

create table public.exercise_set_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercise_id uuid not null, set_number int not null check (set_number > 0),
  target numeric not null check (target >= 0), rest_seconds int check (rest_seconds between 0 and 3600),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (exercise_id, set_number),
  foreign key (exercise_id, user_id) references public.workout_exercises(id, user_id) on delete cascade);

-- ---------- Skills ----------
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  current_stage_id uuid, notes text, archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id));
create table public.skill_stages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill_id uuid not null, position int not null, name text not null, achieved_on date, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (skill_id, user_id) references public.skills(id, user_id) on delete cascade);
alter table public.skills add foreign key (current_stage_id, user_id)
  references public.skill_stages(id, user_id) on delete set null (current_stage_id);
create table public.skill_drills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  skill_id uuid not null, position int not null, name text not null,
  measurement_type measurement_type not null default 'hold_time',
  sets int check (sets > 0), target numeric check (target >= 0), rest_seconds int check (rest_seconds between 0 and 3600), notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (skill_id, user_id) references public.skills(id, user_id) on delete cascade);
create table public.skill_session_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id));
create table public.skill_template_drills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  template_id uuid not null, drill_id uuid not null, position int not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (template_id, user_id) references public.skill_session_templates(id, user_id) on delete cascade,
  foreign key (drill_id, user_id) references public.skill_drills(id, user_id) on delete cascade);
create table public.skill_weekly_plan (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), template_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, weekday),
  foreign key (template_id, user_id) references public.skill_session_templates(id, user_id) on delete set null (template_id));

-- ---------- Date-specific schedule instances (overrides live here, not in the routine) ----------
create table public.scheduled_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system session_system not null, session_date date not null,
  workout_id uuid, skill_template_id uuid, name text not null,
  status session_status not null default 'scheduled', rescheduled_from date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, system, session_date) deferrable initially deferred,   -- allows atomic swaps
  foreign key (workout_id, user_id) references public.workouts(id, user_id) on delete set null (workout_id),
  foreign key (skill_template_id, user_id) references public.skill_session_templates(id, user_id) on delete set null (skill_template_id));

-- ---------- Executed sessions (history snapshots, independent of templates) ----------
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid not null,                        -- generated on device: makes offline sync idempotent (no duplicates)
  scheduled_session_id uuid, system session_system not null, name text not null,
  started_at timestamptz not null, ended_at timestamptz, active_seconds int check (active_seconds >= 0),
  status session_status not null, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id), unique (user_id, client_id),
  foreign key (scheduled_session_id, user_id) references public.scheduled_sessions(id, user_id) on delete set null (scheduled_session_id));
create table public.session_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid not null, position int not null, name text not null,
  measurement_type measurement_type not null,
  status text not null default 'incomplete' check (status in ('completed','incomplete','skipped')),
  rest_seconds int, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (session_id, user_id) references public.workout_sessions(id, user_id) on delete cascade);
create table public.session_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_exercise_id uuid not null, set_number int not null,
  target numeric, actual numeric, completed boolean not null default false, edited boolean not null default false, rest_seconds int,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id), unique (session_exercise_id, set_number),
  foreign key (session_exercise_id, user_id) references public.session_exercises(id, user_id) on delete cascade);
create table public.active_sessions (            -- interrupted-workout recovery; one per system
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system session_system not null, state jsonb not null, updated_at timestamptz not null default now(),
  primary key (user_id, system));

-- ---------- Progress, journal, measurements ----------
create table public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system session_system not null, subject_name text not null, skill_id uuid,
  measurement_type measurement_type not null, value numeric not null, achieved_on date not null,
  source_set_id uuid, is_manual boolean not null default false, note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, achieved_on date not null, skill_id uuid, note text,
  source text not null default 'manual' check (source in ('manual','suggested_accepted')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, entry_date date not null, body text not null default '',
  category text check (category in ('physique','skill','general')),
  linked_exercise text, linked_skill_id uuid, tags text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.body_measurements (          -- values stored metric (kg, cm); converted for display
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  measured_on date not null,
  kind text not null check (kind in ('weight','chest','waist','arms','thighs','height','custom')),
  custom_label text, value numeric not null check (value > 0), note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (kind <> 'custom' or custom_label is not null));

-- ---------- Notifications ----------
create table public.notification_settings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  system session_system not null, settings jsonb not null default '{}', updated_at timestamptz not null default now(),
  primary key (user_id, system));
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null, p256dh text not null, auth text not null, user_agent text,
  created_at timestamptz not null default now(), unique (user_id, endpoint));

-- ---------- Row Level Security: every table, no exceptions ----------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
create policy "own select" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own insert" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "own update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$ declare t text; begin
  foreach t in array array['workouts','weekly_plan','workout_exercises','exercise_set_targets','skills','skill_stages','skill_drills',
    'skill_session_templates','skill_template_drills','skill_weekly_plan','scheduled_sessions','workout_sessions','session_exercises',
    'session_sets','active_sessions','personal_records','milestones','journal_entries','body_measurements','notification_settings','push_subscriptions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('create policy "own select" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "own insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
  -- updated_at triggers on every table that has the column
  for t in select table_name from information_schema.columns where table_schema='public' and column_name='updated_at' loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon;      -- signed-out visitors get nothing

-- ---------- Atomic routine save (security invoker: RLS still applies) ----------
create function public.save_weekly_routine(p_days jsonb) returns void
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
      if wid is null then insert into workouts(user_id, name) values (uid, nm) returning id into wid; end if;
    end if;
    insert into weekly_plan(user_id, weekday, workout_id) values (uid, i, wid)
      on conflict (user_id, weekday) do update set workout_id = excluded.workout_id;
  end loop;
end $$;
revoke execute on function public.save_weekly_routine(jsonb) from public, anon;
grant  execute on function public.save_weekly_routine(jsonb) to authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.save_weekly_routine(jsonb) to authenticated;
revoke all on all tables in schema public from anon;
revoke execute on function public.save_weekly_routine(jsonb) from anon, public;
