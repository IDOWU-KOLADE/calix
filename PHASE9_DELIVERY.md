# CALIX Phase 9 delivery (revision 5): workout blocks, combined sessions, schedule sync, day-by-day routine PDF, personalised PDF titles, clearer workout screen

## Revision 5: three fixes
### A. Build fix: duplicate import in `components/AppProvider.tsx`
My Phase 9 patch added a second `import { readActive } ...` although `readActive` was already imported on the long `@/lib/session` line. The duplicate is removed. I also scanned every `.ts`/`.tsx` file for any identifier imported twice: none left.
### B. PDF titles use the saved name
`Profile > Your name` (the existing `profiles.display_name`, no new field) now titles the PDFs exactly as typed: `SKOLADE's Physique Routine` (whole physique routine), `SKOLADE's Workout Routine` (a single workout; the workout name stays as the first line), `SKOLADE's Skills Routine` (skill progression and skill training, told apart by the line under the title). The title appears in the page header, the heading, the footer and the PDF's document title. No name (empty, blank or not loaded yet): the previous generic titles are unchanged (`Physique routine`, `Workout: LEG A`, `Skill progression`, `Skill training`). The day-by-day layout and all content are identical with and without a name. Limit: the PDF uses the standard Helvetica font, so letters outside Latin (for example Chinese or Arabic) print as `?`; accented Latin letters work.
Files: `lib/routinePdf.ts`, `components/ProfileExtras.tsx`, `tests/pdf_routine.test.ts`, `tests/pdf_check.py`.
### C. Workout screen: TARGET vs ACTUAL made unmistakable
**Root cause found by rendering the real screen:** a CSS rule written later for the exercise editor (`.setrow{display:grid;grid-template-columns:52px 1fr auto}`) overrode the active-set layout, so the current set was squashed into one row: "Set 1" overlapped "target 8 reps", the number box collapsed to nothing, and the Complete set button ran off the screen. The new layout uses its own class names (`a-...`) so it cannot be overridden again. UI only: every handler still calls the same functions (`completeSet`, `startHold`, `editSet`, `undoSet`, `goTo`, `quickToggle`, pause/resume, rest controls); set data, saving, records, history, offline and scheduling are untouched.
**What you see now (detailed mode):** `SET 1 OF 3` / `YOUR TARGET  8 reps` / `HOW MANY REPS DID YOU ACTUALLY DO?` / big − number + with the unit written underneath / "Starts at your target. Change it if you did more or less." / big `Complete set 1`. Finished sets read `Target 8 reps … You did 9 reps` with a pencil to correct. Upcoming sets show their target and `Up next`. Wording per measurement: reps; **seconds** for holds (stopwatch with "Hold time so far", or enter seconds manually, with a way back to the stopwatch); attempts; successful attempts; distance (metres); custom (neutral "What did you actually record?", no invented unit). 1 rep / 1 second are singular.
**Whole flow:** top bar buttons now have words (Finish, Pause/Resume, Sound/Muted) and are 60 px tall; "Exercise 2 of 4 · 5 of 10 sets done"; the rest card shows the clock, what is next, and Pause / +15 s / Skip; when all sets of an exercise are recorded a big `Next: <exercise>` button appears; Previous / All / Next / Skip / Finish are 56 px with words; quick mode shows the target ("8 / 8 / 6 reps, 3 sets"), says nothing is recorded, and has one big button; the correction sheet shows the target and "What you actually did". Prepare says "Target: 3 sets: 8 / 8 / 6 reps · rest 90 s" and explains that you will enter what you actually did; the completion screen uses the same unit words. On phones about 640 px tall, spacing tightens and secondary info is hidden during a rest so the Complete set button stays on screen.
Files: `components/train/Active.tsx`, `components/train/words.ts` (new), `components/train/Prepare.tsx` (wording), `components/train/Done.tsx` (units), `app/globals.css` (new `a-` styles appended), `tests/trainwords.test.ts`, `tests/e2e_active/*`.
**Executed here and PASSED:** `tests/trainwords.test.ts` (8 checks) and a Chromium click-through of the real components with the real CSS (54 checks): reps (target shown, actual starts at target, +/− and typing, Complete set, "You did", correction sheet, rest +15 s / Skip / next set ready), pause and resume, navigation (Previous / Next / All exercises), timed holds (stopwatch, Finish hold, manual seconds, back to stopwatch), attempts / distance / custom wording, quick mode (mark complete and undo), combined-session section label, the "Next exercise" button; at 390x844, 360x640 and 320x568: every control at least 44 px, no sideways scrolling, smallest text 12 px; the Complete set button is on screen without scrolling at 390x844 and 360x640 (and just on screen during a rest at 360x640). I also looked at the rendered screenshots before and after (before: crushed set row; after: clear target/actual).
**Not executed:** a real phone (touch feel, sunlight, sweaty hands), the real lucide icons (the test uses placeholder shapes of the same size), a real workout saved end to end against live Supabase, the screen-wake-lock and audio alerts during a set, iOS Safari, landscape orientation, large system font sizes. Skill-session pages were not changed or re-checked.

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
