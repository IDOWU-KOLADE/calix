Test scripts used to verify Phase 4 (not part of the app build; the app never imports them).
- db_stub.sql: a Supabase-like stub (roles, auth.uid) with NO default privileges, so missing grants show up. Apply it, then migrations 001, 003, 004.
- db_schedule.sql / db_sessions.sql: SQL tests (lazy sessions, idempotent save, records, previous performance, RLS, anon blocked).
- engine_logic.test.ts: timer, rest, hold, pause and payload logic. Run with `npx tsx tests/engine_logic.test.ts` (adjust the import path).
- e2e_phase4.py: Playwright browser test against PostgREST. Needs the stub database, PostgREST v12.2.3, a small CORS proxy and a minted test JWT.

Added with the profile picture and alert-volume improvements:
- db_storage_stub.sql: stand-in for Supabase Storage's database side (storage.buckets, storage.objects with RLS on, storage.foldername). Apply after db_stub.sql and before migration 005.
- db_avatars.sql: profile picture security (own folder only, no other bucket, no path tricks, check constraint on avatar_path, other users and signed-out blocked).
- storage_double.js: TEST DOUBLE for the Storage HTTP API plus a PostgREST proxy on :3200. It applies the real storage.objects policies but is NOT the real Storage service. Its own role needs `grant usage on schema storage` and `select on storage.buckets`.
- e2e_avatars.py: browser test (mobile, 320 px, desktop): upload and crop, immediate Home update, refresh, logout/login, other device, other user, change, remove, failures, plus the rest and hold alerts inside the real workout screens.
- alerts_loudness.py: renders the real alertUser() code offline in Chromium and prints peak, average level and length. Usage: bundle old and new lib/alerts.ts with esbuild (--format=iife --global-name=Alerts) and pass both files.

Phase 5 additions: db_skills.sql (skills, history protection, separation, row-level security), e2e_phase5.py (browser test: create skill, stages, drills, skill session, schedule, run it,
rename/delete everything, confirm history and records are unchanged, physique unaffected). Both e2e scripts read test settings from the environment described above.

Phase 6 additions:
- db_schedule6.sql: schedule rules in real Postgres (one-time move, reschedule a missed session to today, swap, refusals: finished / past day / other week / lost or duplicated session / workout in progress, skill independence, a day arriving turns an override into a normal session without re-creating the moved-away one, "update my routine" leaves no overrides, deleting a workout removes only its future overrides, other users and signed-out blocked, no SECURITY DEFINER). Needs migrations 001, 003-007.
- schedule_logic.test.ts: the planner (move, swap, shift ripple, suggestions) incl. 400 random weeks proving no plan ever loses, duplicates or mis-places a session. Run with `npx tsx tests/schedule_logic.test.ts`.
- e2e_phase6.py: browser test with a CONTROLLED CLOCK (Playwright context.clock.install) so "today" is Wed 2026-12-09: week and agenda, missed-session suggestion, move, swap, shift, update-routine, past weeks, workout in progress lock, other user, 320 px, desktop, day arrives (Friday), offline message.
- Test-environment lessons: stop PostgREST and the storage double BEFORE dropping/rebuilding the database (open connections make the drop fail silently and tests then run on old data); pass SQL to psql via stdin, not shell quotes; dates must be fixed-format (some locales print "9 Wed").


## Audio settings (Phase 7 slice 1)
- `npx tsx tests/audio_logic.test.ts`: gain mapping, defaults, mute, legacy data (no browser).
- `python3 tests/audio_settings.py old.js new.js`: renders the real lib/alerts.ts offline in Chromium at several settings (old = Phase 6 alerts.ts, bundled with esbuild `--bundle --format=iife --global-name=Alerts`).


## Phase 7 (History, Progress, Journal, Body)
- `npx tsx tests/stats.test.ts`: consistency, subjects, units, milestone suggestions.
- `tests/db_phase7.sql`: migration 008 (correct_session, recompute, trail, isolation, signed-out). Run with the same harness as the other db_*.sql tests. Written without PostgreSQL available: run it before trusting 008 beyond reading.
- `tests/e2e_phase7/`: browser test of the real History and Progress code against an in-memory fake Supabase client (build.cjs bundles it; run.py drives Chromium). It tests the UI and data flow, not the SQL. Paths inside are the sandbox paths: adjust them.


## Phase 8
- `npx tsx tests/phase8.test.ts`: ZIP (CRC), CSV, notification settings repair, completion sound, PDF text and paging. `npm test` runs every unit test.
- `tests/db_phase8.sql`: migration 009 (reminder timing, duplicates, time zones, schedule moves, permissions, account deletion). NOT RUN by the author (no PostgreSQL available). Needs a `service_role` role in the stub (the script creates it).
- `tests/audit_rls.sql`: read-only security audit; every query must return no rows.
- CI: `.github/workflows/ci.yml` (type-check, unit tests, production build).


## Phase 9 (workout blocks)
- `npx tsx tests/blocks.test.ts` (autocomplete, `+`, validation, rename-proof routine, uppercase) and `tests/combined.test.ts` (one session, sections kept). `npm test` runs all unit tests.
- `tests/db_phase9.sql`: migration 010 (routine saves, immediate refresh of unstarted sessions, completed/active/moved sessions untouched, deleting a block, sections in history, two-user and signed-out checks, permanent swap). NOT RUN by the author (no PostgreSQL available).
- `tests/e2e_phase9/`: browser check of the weekly-structure editor (Playwright + esbuild with stubs, as in e2e_phase8). Paths inside are from the author's sandbox.

## Routine PDF (day-by-day)
- `npx tsx tests/pdf_routine.test.ts` builds sample PDFs (one block, two, three, four combined blocks, rest days, a block reused on several days, long notes) into /tmp/routine_pdf; then `python3 tests/pdf_check.py` (needs `pypdf`) reads the PDF back and checks every day's headings, sections and exercises in order, that no exercise is split across a page, and that no workout library section remains.

## Training screens
- `npx tsx tests/trainwords.test.ts`: wording of targets and "what did you actually..." questions per measurement type.
- `tests/e2e_active/`: renders the REAL Active/Prepare/Done components with the real `globals.css` in Chromium (Playwright + esbuild, lucide icons stubbed) and clicks through reps, holds, other measurement types, quick mode, rest, pause, correction, navigation; measures touch targets, sideways scroll and text size at 390x844, 360x640 and 320x568. Run `node build.cjs && python3 test_active.py` (paths inside are from the author's sandbox).
