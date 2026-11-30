# CALIX (Phase 5: skills)

## One-time Supabase setup
1. Create a Supabase project, then run the files in `supabase/migrations/` in order in the SQL Editor: `001_calix_schema.sql`, `003_workouts.sql`, `004_sessions.sql`, `005_avatars.sql` (profile pictures: adds `profiles.avatar_path`, creates the private `avatars` Storage bucket and its policies), then `006_skills.sql`, then `007_schedule.sql` (Schedule: one-time moves and swaps) (skills: stages, drills, skill sessions, skill schedule, history snapshots). (`002_grants.sql` is only for projects that ran an older 001 without the grants at its end.)
2. Copy `.env.example` to `.env.local` and fill in the Project URL and the anon/publishable key.
3. In Supabase > Authentication > URL Configuration, set the Site URL and add your app address under Redirect URLs.

## Run
    npm install
    npm run dev      # http://localhost:3000

## Security rules
- Only the public URL and anon/publishable key go in this project. The service_role/secret key must never be added here.
- Row Level Security is enabled and forced on every table. Do not disable it.
- The migration must be run once. To start over, delete the project data from the Supabase dashboard rather than re-running it.

## Roadmap
See `docs/ROADMAP.md`.
