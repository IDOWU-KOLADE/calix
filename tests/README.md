Test scripts used to verify Phase 4 (not part of the app build; the app never imports them).
- db_stub.sql: a Supabase-like stub (roles, auth.uid) with NO default privileges, so missing grants show up. Apply it, then migrations 001, 003, 004.
- db_schedule.sql / db_sessions.sql: SQL tests (lazy sessions, idempotent save, records, previous performance, RLS, anon blocked).
- engine_logic.test.ts: timer, rest, hold, pause and payload logic. Run with `npx tsx tests/engine_logic.test.ts` (adjust the import path).
- e2e_phase4.py: Playwright browser test against PostgREST. Needs the stub database, PostgREST v12.2.3, a small CORS proxy and a minted test JWT.
