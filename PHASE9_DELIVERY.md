# CALIX Phase 9 delivery (revision 4): workout blocks, combined sessions, schedule sync, day-by-day routine PDF

## Revision 4: Routine PDF is now a practical day-by-day training document
**Problem:** the PDF showed the weekly schedule and then a separate list of saved workouts, so you had to combine the blocks yourself.
**Now (Profile > Your data > Routine PDF > "Whole physique routine"):**
1. **Week at a glance**: each day and its blocks (`MONDAY  LEG A + CORE A`), REST for rest days.
2. **Every day in full**: a heading bar per day (`MONDAY  TRAINING DAY`), the full name of the day, then `SECTION 1: LEG A`, `SECTION 2: CORE A`... in exactly the order of your weekly structure. Under each section the exercises in their saved order with measurement type, number of sets, the target of every set (reps or hold seconds), rest (or "default rest"), and the exercise's notes; a block's own notes appear under its section. A single-block day lists its exercises directly (no section bar).
3. **Rest days**: a "REST DAY" bar and "Rest day. No exercises." No exercise list.
4. **Reused blocks**: listed in full again under each day that uses them.
5. **No workout library section.** Nothing is invented: exercises, sets and notes come only from your saved workouts; a day whose workout cannot be found says so instead of guessing.
6. **Readability**: a day is kept on one page when it fits; otherwise at least the day heading and its first exercise stay together; an exercise is never split across two pages; a page that continues a day is labelled `SATURDAY: ... (continued)`. Same CALIX look (dark bars, lime accents).
The single-workout, skill progression and skill training PDFs are unchanged (the single-workout title is now uppercase like everywhere else).
Files: `lib/pdf.ts` (page-keeping helpers, day/section bars), `lib/routinePdf.ts` (day plan builder + new layout), `components/ProfileExtras.tsx` (one label), `tests/pdf_routine.test.ts`, `tests/pdf_check.py`, `tests/run-unit.js`, `tests/README.md`. Scheduling, workout data and the database are untouched.
**Executed here and PASSED:** `tests/pdf_routine.test.ts` (9 checks on the resolved plan: one block, two, three and four blocks, rest days, PUSH A reused on two days and CORE A on three, block and exercise order, older name-only data, unknown workout lists nothing) and `tests/pdf_check.py` (reads the generated 6-page PDF back: all 7 day headings in order; every day's sections and exercises present in the right order; rest days have no exercises; real details present (sets, hold seconds, rest, notes); no exercise cut off at a page end; continued label only where a day spans pages; no library section; reused blocks repeated under each day). I also opened and looked at the rendered pages. The Profile "Download PDF" button was also run in Chromium with sample data (it produced `calix-physique-routine.pdf` with no page errors). **Not executed:** downloading or sharing the PDF on a real phone, and generating it from your live saved routine.

## Revision 3: Enter-key fix in the weekly-structure editor (only change)
**Bug:** with a block already selected, typing its exact name and pressing Enter could add a *different* block (for example typing LEG A when LEG AB exists picked LEG AB), and an exact match to an empty block did the same.
**Fix:** an exact match to a saved block now always decides the outcome (`enterAction` in `lib/blocks.ts`): it is picked, or refused with a clear message (already in this day / no exercises yet / day is full). Only text that matches no saved block falls back to the first suggestion; unknown text shows the "not a saved workout" message. The message appears immediately and clears when the text changes.
Files: `lib/blocks.ts`, `components/DayComposer.tsx` (also dropped an unused import), `tests/blocks.test.ts`, `tests/e2e_phase9/run2.py` + `entry2.tsx`. Scheduling, the database migration and everything else are unchanged.

## What changed in revision 2
1. **Future sessions follow the weekly structure.** Future days normally have no database row (they are read live from the routine, or from a one-time override), so they already follow an edit at once. `refresh_unstarted` now also repairs any dated row from TODAY FORWARD. It rewrites a row only if: status "scheduled"; not moved on purpose; no one-time override for that date; no saved workout linked; no workout running (server copy, or this device's date list). A row for a day that is now rest is removed. Finished rows are never touched. Home and Schedule read the same function (`schedule_week` -> `schedule_slot`), and both reload when the structure or a workout changes.
2. **Workouts are created BEFORE they are assigned.** The names-only creation step is gone. The weekly structure only offers saved workouts that have exercises; typing an empty or unknown name is refused with the reason. With no usable workout, onboarding shows "Create your workouts first" with a link to Manage workouts (the intro is shown once). Older days that already hold an empty block are not forced to change.
3. Backup is no longer a prerequisite.

## 1. SQL (one file)
Supabase > SQL Editor > New query > paste ALL of `supabase/migrations/010_workout_blocks.sql` > Run. Expect "Success. No rows returned". Additive, one transaction, safe to run twice. If it errors nothing changes: paste the error.
Check (read-only), expect cols = 3:

    select (select count(*) from public.weekly_plan_blocks) as blocks,
           (select count(*) from public.weekly_plan where workout_id is not null) as training_days,
           (select count(*) from information_schema.columns where table_schema='public' and ((table_name='scheduled_sessions' and column_name='block_ids') or (table_name='schedule_overrides' and column_name='block_ids') or (table_name='session_exercises' and column_name='section'))) as cols;

Then `tests/audit_rls.sql`: every result empty.

## 2. Files
Delete: none.
New: lib/blocks.ts, components/DayComposer.tsx, supabase/migrations/010_workout_blocks.sql, tests/{blocks,combined}.test.ts, tests/db_phase9.sql, tests/e2e_phase9/*, PHASE9_DELIVERY.md.
Modified: lib/{routine,repo,workouts,session,schedule,stats,training}.ts, components/{AppProvider,ScheduleProvider}.tsx, components/train/{Prepare,Active}.tsx, components/history/SessionDetail.tsx, app/{page,train/page,onboarding/page,workout/page,workouts/page,schedule/page}.tsx, tests/run-unit.js, tests/README.md, docs/ROADMAP.md.

## 3. Git (development branch only; do not merge to main yet)
    git status                 # "On branch <dev branch>"
    git checkout <dev-branch> && git pull
    # copy the CONTENTS of the inner calix folder over your project (keep .git and .env.local)
    npm install
    npm test
    git add -A
    git commit -m "Phase 9: workout blocks, combined sessions, schedule sync (rev 2)"
    git push

## 4. Test report
### Executed here (offline sandbox) and PASSED
| What | Result |
|---|---|
| `tests/blocks.test.ts` (autocomplete only from saved blocks that have exercises, `+`, unknown/empty/duplicate names refused, reorder, rename-proof routine, uppercase, **plus 8 new Enter-key regression checks**) | 37 checks passed |
| `tests/combined.test.ts` (one session with sections; blocks and sections reach the save payload) | 5 passed |
| Existing suites re-run: engine, schedule planner, stats, audio, Phase 8, account deletion | all passed |
| Browser (Chromium) test of the weekly-structure editor with a fake database: suggestions, `+`, unknown name, empty block, reorder, remove, no duplicate, REST, **and the exact Enter-key scenario (LEG A selected, type `leg a`, Enter: nothing else is added, duplicate message shown, message clears on typing, partial text still uses the first suggestion)** | passed, no page errors |
| Syntax check of every TypeScript file; type-check of the library files against stub types | passed |
### NOT executed (unverified)
| What | Why |
|---|---|
| **Migration 010 and `tests/db_phase9.sql`** (all database behaviour: future-row refresh, completed/moved/override/active protections, rest handling, deleting a block, sections in history, two-user and signed-out security, swaps) | no PostgreSQL available here |
| `next build` / Vercel build, `npm run lint` | no network, no Next packages here |
| Whole-app flows in a browser: Home, a full workout, Schedule screens, History with sections, onboarding page end to end | only the editor component was run in a browser |
| Offline sync, live Supabase, real phone | not reachable |

## 5. Please test on the Preview
1. Manage workouts: create LEG A, LEG B, CORE A with exercises.
2. Weekly structure: LEG A on Monday, LEG A + CORE A on Tuesday, three blocks on another day; try a made-up name and an empty workout (both must be refused).
3. Edit today's structure before starting: Home and Schedule must both show the new workout; start it and check the exercises.
4. Edit a LATER day: open Schedule next week and check it shows the change.
5. Start a workout, edit the structure, confirm the running session is unchanged.
6. Finish a workout, edit that day, confirm Home still shows it completed; Train again must save a separate session.
7. Move a session in Schedule, then edit the structure: the moved session must stay.
8. New account: no workouts -> the weekly structure sends you to Manage workouts.
