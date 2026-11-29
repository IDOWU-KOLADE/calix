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
