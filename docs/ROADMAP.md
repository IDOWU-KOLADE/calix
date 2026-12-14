# CALIX roadmap (kept current; nothing from the original specification is dropped)

## Done
1. Foundation  2. Cloud and auth (Supabase Auth + Postgres, RLS everywhere)  3. Routine builder (weekly template, workouts, exercises)
4. **Workout engine (physique)**: prepare, train, complete; rest and hold timers; pause; resume after interruption; partial and cancelled sessions;
   previous performance; personal records; offline finish with later sync (idempotent); dated sessions created lazily from the weekly template.

## Improvements after Phase 4
- **Profile picture**: upload, crop (drag and zoom), change, remove. Private Supabase Storage bucket `avatars` (migration `005_avatars.sql`), one 512x512 JPEG per user at `<user id>/<time>.jpg`, `profiles.avatar_path` points at the current file, a copy is cached on the device. Shown top-right on Home and on Profile; default silhouette when none.
- **Louder alerts** (`lib/alerts.ts`): rest = 3 bursts of a two-beep square-wave chirp (1.8 s); hold target = 10 pulses over 5 s, played once. Both run through a limiter at full scale. Measured +21 dB (rest) and +25 dB (hold) against the earlier sine beeps. A web page cannot change the device volume.
- **Account deletion (Phase 8) must also delete the user's `avatars/<user id>/` files** (Storage objects are not removed by the database cascade).

5. **Skills**: skills with manual stages and drills, skill sessions (drills from any skill), separate skill weekly schedule, skill training on the Phase 4 engine,
   history snapshots (skill, stage, drill names) that edits and deletions never change, records kept separate from physique.

## Rules for dated sessions (approved)
- The weekly routine is a permanent recurring template. It is never recreated.
- Dated sessions are created lazily, only up to today. Future days stay "virtual", so routine edits change all future days but never an existing record.
- Past completed sessions are immutable. Past unfinished days become Skipped automatically. Rest days never create a row and are never missed.
- An unscheduled workout (for example on a rest day) never changes the routine.

## Phase 6: Schedule (original rescheduling logic, must be preserved)
- Weekly view and agenda; scheduled-session instances; missed days suggest or become Skipped.
- **Move only this session**: one-time move; does not touch the weekly template.
- **Move this session and shift subsequent sessions**: temporary shift; does not touch the weekly template.
- **Same-week swap** (for example Monday <-> Thursday): both workouts stay accounted for; the other workout can never silently disappear.
- Neither option changes the weekly template unless the user deliberately edits the template (scope chooser: this session only / update the routine).
- (The unique key on scheduled sessions is already deferrable so swaps can be done atomically.)

## Phase 7: History, Progress, Journal, Body measurements
History with limited editing and PR recalculation, consistency (defined with the user), milestones, journal, body measurements.

## Phase 8: Settings, data and PWA (original spec items kept here)
- Units (metric stored, imperial displayed), rest defaults, sound and vibration preferences (stored in profile), export my data, delete account (secure server function), routine PDF export.
- PWA: web manifest, icons, splash, **service worker** (offline cold start), install prompt, desktop sidebar layout, onboarding polish, Inter Tight font.
- **Notification preferences and push subscriptions**: Web Push with VAPID; Supabase scheduled functions send reminders; the secret key stays server-side only.
- Proper SMTP provider for auth emails; optional Google sign-in.

## Cross-cutting requirements from the original specification (status)
| Requirement | Status |
|---|---|
| Supabase authentication and PostgreSQL | Done (Phase 2) |
| User profiles, workout plans, weekly templates | Done (Phases 2 and 3) |
| Exercise records and completed sessions | Done (Phase 4 physique, Phase 5 skill) |
| Secure database policies (RLS, composite foreign keys, explicit grants) | Done; every new table or function repeats the pattern |
| Offline workout logging with later synchronization | Done for finished workouts (Phase 4). Offline cold start of the app itself needs the service worker (Phase 8) |
| Cloud synchronization | Done for routine, workouts, sessions. Active-session copy is best effort |
| Temporary schedule changes | Phase 6 |
| Notification preferences and push subscriptions | Tables exist; UI, Web Push and scheduled sending in Phase 8 |
| Service worker | Phase 8 |


## Phase 6: Schedule (built)
Week and Agenda views for Physique and Skill together; tap a session for actions. Everything below changes ONE Monday-to-Sunday week only, never the weekly routine, unless the user chooses "Update my routine too".
- **Move** a session to a free day (a day with no session). **Swap** two sessions. **Insert and shift later sessions** (a ripple: each session in the way moves one day later until a free day absorbs it; refused if it would run past Sunday, so nothing is ever dropped). Every change shows a before/after review and needs an explicit Confirm.
- **Missed session** (Skipped, still inside the current week): the app suggests the earliest free day from today on; the user approves, picks another day, or leaves it Skipped. No carry-over to another week.
- **Rules (also enforced by the database, `apply_schedule_changes`)**: same Monday-Sunday week only; never onto a day that has passed (so a swap that would put a session on a past day is refused: use Move to a free day or Insert and shift); completed, partly done and cancelled sessions are never moved; a day with a workout in progress is locked; the set of sessions before and after must be identical (nothing lost or duplicated). Skill and Physique are independent.
- **Where one-time changes live**: `schedule_overrides` (rest = "this date has no session", session = "this session is here", with `moved_from`). Dated sessions are still created lazily up to today (approved rule); an override becomes a normal dated session on its day, remembering `rescheduled_from` (for Phase 7 consistency: a moved session is a rescheduled one). `schedule_state.materialized_through` (= yesterday) stops a moved-away session being re-created from the routine; today is always re-checked.
- **Update my routine too** is offered only for a plain move or swap (two days): the database swaps those two weekdays in `weekly_plan` / `skill_weekly_plan` in the same transaction and removes overrides that now duplicate the routine.
- **Home** reads the effective week (`ScheduleProvider`, RPC `schedule_week`) so a moved session shows on its new day and not the old one; if the server can't answer (offline, or 007 not run yet) Home falls back to the weekly routine.
- Rescheduling needs a connection (it is not queued offline). Past weeks are read-only.
- Open for Phase 7: History and consistency should count a session with `rescheduled_from` as "Rescheduled"; a Skipped session that was moved away no longer exists as a row (it is represented by the moved session).


## Phase 7, slice 1: Audio Settings (done)
Profile -> Audio: mute, master volume, rest alert volume, hold alert volume, Test buttons (hold has Stop), vibration on/off, reset.
- Effective gain = master x per-alert, slider mapped in decibels (1% = -39.6 dB ... 100% = 0 dB), applied before the limiter in lib/alerts.ts. 100% = the Phase 4 approved loudness (default); sliders only reduce it.
- Mute is the existing `sound` flag in calix:alerts (shared with the workout screen button). Vibration is separate in Profile.
- Stored on the device (calix:alerts, so alerts work offline) and in the account inside profiles.sound_prefs under the key "audio". NO migration needed.
- Still to do in Phase 7: History, Progress, Journal, Body measurements (migration 008).


## Phase 7, remaining parts (done): History, Progress, Journal, Body measurements
- Migration 008: indexes; session_corrections (append-only trail with the ORIGINAL values); recompute_subject_records; correct_session (atomic limited editing: values, done marks, notes only).
- History: Timeline and Calendar, filters (date range, type, skill, exercise, status incl. Skipped and Rescheduled), summary then full breakdown, limited editing with correction history. Quick-mode sets may be given numbers when correcting.
- Progress: Overview, Physique, Skills, Records and Milestones (manual add, suggestions the user decides, manual record correction), Consistency, Journal, Body (metric or imperial).
- Consistency = completed / planned, rest days excluded. Planned = due sessions (completed, partial, cancelled, skipped). Today's waiting session and future days are "Upcoming". Partial, cancelled, skipped are not completed. A moved session counts once, where it ended up. Needs at least 3 planned for a percentage. No streaks.
- Units: profiles.unit_system (Profile and Body). Stored metric (kg, cm).
- Charts: inline SVG (components/Chart.tsx). No library added.
- Removed: app/[section] placeholder.


## Phase 8 (built): Settings, data and PWA
- **PWA**: `public/manifest.webmanifest`, icons (any + maskable), hand-written `public/sw.js` (pages network-first with device copy offline; `/_next/static` cache-first; never touches Supabase), install card in Profile, "new version ready" banner (`public/version.json`, written by `scripts/write-version.js` before each build; an update never swaps in by itself and is hidden on the workout screen). Desktop sidebar at 900 px and wider. Inter Tight loaded from Google Fonts (cached by the service worker; system font if offline the first time).
- **Reminders (Web Push)**: migration 009 (`notification_log`, `push_due`, `push_slot`, `push_drop_subscriptions`), Edge Function `supabase/functions/send-reminders`, UI in Profile. Six types, per system. Times are the user's local time (`profiles.timezone`, set from the device). Every reminder is claimed in `notification_log` before sending (no duplicates) and always computed from the CURRENT schedule including one-time moves (no stale reminders). Per-day cap. Setup: `docs/OWNER_SETUP.md`.
- **Settings**: display name, workout (rest) defaults, one audio system (rest, hold, completion sounds each with on/off, volume, test; mute; vibration), units (Phase 7), reminders.
- **Data**: Export my data (ZIP: JSON, CSV per table, readable training log), routine PDFs (zero-dependency generator `lib/pdf.ts`), Delete account (`delete_my_account`, the app removes avatar files first).
- **Onboarding**: three skippable intro slides, then the compulsory weekly structure, then an optional `/setup` checklist.
- **Not built**: Google sign-in (owner chose to skip). SMTP is configuration only (OWNER_SETUP step 6).


## Phase 9 (built): workout blocks, combined sessions, immediate routine updates
- **Blocks**: a workout is a reusable block (names UPPERCASE). The weekly structure is an ordered list of block ids per day (`weekly_plan_blocks`, migration 010); `weekly_plan.workout_id` mirrors the first block for older app versions. The structure editor only offers saved blocks that have exercises (autocomplete, `+` to add the next, remove, reorder) and never creates a workout.
- **Combined session**: one scheduled session named `LEG A + CORE A`, one workout screen with a section per block; each saved exercise stores its section as text.
- **Stale-session fix**: `refresh_unstarted` rewrites every dated row from today forward, only when it is unstarted, not moved on purpose, has no one-time override, is not linked to a saved session and is not running (a row for a day that is now rest is removed). Future days without a row are read live from the routine. It runs when the structure is saved and on every load.
- **Unchanged on purpose**: moves, swaps and Insert and shift stay within one Monday to Sunday week; completed/partial/cancelled sessions are never rewritten; a running workout is frozen; Train again records a separate session.
