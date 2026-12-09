# CALIX (Phase 8: PWA, reminders, settings, data export, PDF, account deletion)

## One-time Supabase setup
1. Create a Supabase project, then run the files in `supabase/migrations/` in order in the SQL Editor, each once: `001_calix_schema.sql`, `003_workouts.sql`, `004_sessions.sql`, `005_avatars.sql` (profile pictures), `006_skills.sql`, `007_schedule.sql` (Schedule tab) and `008_history_progress.sql` (Phase 7: History corrections, record recompute, indexes) and `009_notifications_and_account.sql` (Phase 8: reminders, account deletion). `002_grants.sql` is only for a project whose 001 predates the grants block. 008 and 009 are re-runnable.
   Reminders also need the steps in `docs/OWNER_SETUP.md` (Edge Function, keys, schedule).
2. Copy `.env.example` to `.env.local` and fill in the Project URL and the anon/publishable key.
3. In Supabase > Authentication > URL Configuration, set the Site URL and add your app address under Redirect URLs.

## Run
    npm install
    npm run dev      # http://localhost:3000 (the service worker only runs in a production build)
    npm test         # browser-free unit tests
    npm run build    # writes public/version.json first, then the static site in out/

## Security rules
- Only the public URL and anon/publishable key go in this project. The service_role/secret key must never be added here.
- Row Level Security is enabled and forced on every table. Do not disable it.
- The migration must be run once. To start over, delete the project data from the Supabase dashboard rather than re-running it.

## Roadmap
See `docs/ROADMAP.md`.
