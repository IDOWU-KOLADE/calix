# CALIX Phase 8 delivery

## Files to DELETE from your project (copying never deletes)
None. Phase 8 removes no files.

## New files
public/manifest.webmanifest, public/sw.js, public/apple-touch-icon.png, public/icons/*, scripts/write-version.js, vercel.json, .github/workflows/ci.yml,
supabase/migrations/009_notifications_and_account.sql, supabase/functions/send-reminders/index.ts, docs/OWNER_SETUP.md,
lib/{pwa,push,zip,exportData,account,pdf,routinePdf}.ts, components/{Pwa,NotificationSettings,ProfileExtras}.tsx, app/setup/page.tsx, app/error.tsx,
tests/{phase8.test,account.test}.ts, tests/{run-unit.js,db_phase8.sql,audit_rls.sql}, tests/e2e_phase8/*

## Modified files
package.json (prebuild + test scripts), next.config.js, .gitignore, README.md, docs/ROADMAP.md, tests/README.md, tests/engine_logic.test.ts (import path fixed),
app/layout.tsx, app/globals.css, app/page.tsx (greeting uses your name), app/profile/page.tsx, app/onboarding/page.tsx,
components/{Shell,AppProvider,AudioSettings}.tsx, components/train/Done.tsx, lib/{alerts,repo}.ts

## Order
1. Supabase SQL Editor: run 009, then tests/audit_rls.sql (all results must be empty). 2. Git (below). 3. Preview test on phone. 4. Reminder setup: docs/OWNER_SETUP.md steps 2-5. 5. Merge to main.

## Git
    git status                      # must say "On branch <your dev branch>"
    git checkout <dev-branch> && git pull
    # copy the CONTENTS of the inner calix folder over your project (keep .git and .env.local), then:
    npm install
    npm test
    npm run build                   # optional, needs .env.local
    git status
    git add -A
    git commit -m "Phase 8: PWA, reminders, settings, export, PDF, account deletion"
    git push
Then test the Preview URL, then merge the dev branch into main (Pull Request on GitHub).
