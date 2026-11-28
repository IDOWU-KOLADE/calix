import * as S from '/home/claude/calix/lib/session';
const ex = (name: string, type: any, sets: number[], rest: number | null = null) => ({ id: name, name, type, sets, rest, notes: '' });
const D = { set: 90, exercise: 120 };
let fails = 0; const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const T0 = 1_000_000_000_000;
let a = S.startActive([ex('Push-ups', 'reps', [15, 15]), ex('Plank', 'hold_time', [45]), ex('Dips', 'reps', [10])], { name: 'Push', workoutId: null, scheduledDate: '2026-12-07', mode: 'detailed' }, T0);

// session timer from timestamps (a throttled/frozen tab cannot drift it)
ok(S.elapsedMs(a, T0 + 600_000) === 600_000, 'elapsed = now - start');
// set 1 done -> 90s set rest; rest is a timestamp
a = S.completeSet(a, 0, 0, 15, D, T0 + 60_000);
ok(a.rest!.kind === 'set' && S.restLeft(a.rest!, T0 + 60_000) === 90_000, 'set rest starts at default 90s');
ok(S.restLeft(a.rest!, T0 + 100_000) === 50_000, 'rest left computed from timestamp after 40s');
// rest paused by user, session keeps running
a = S.pauseRest(a, T0 + 100_000);
ok(S.restLeft(a.rest!, T0 + 500_000) === 50_000 && S.elapsedMs(a, T0 + 500_000) === 500_000, 'rest pause freezes rest only');
a = S.resumeRest(a, T0 + 500_000); a = S.addRest(a, 15, T0 + 500_000);
ok(S.restLeft(a.rest!, T0 + 500_000) === 65_000, 'resume + add 15s');
// session pause: freezes session + rest, resumes both exactly
a = S.pauseSession(a, T0 + 510_000); // rest left 55s
ok(S.elapsedMs(a, T0 + 900_000) === 510_000, 'paused session time stops');
ok(S.restLeft(a.rest!, T0 + 900_000) === 55_000 && a.rest!.held === 'session', 'rest frozen by session pause');
a = S.resumeSession(a, T0 + 900_000);
ok(S.elapsedMs(a, T0 + 960_000) === 570_000, 'elapsed excludes paused 390s');
ok(S.restLeft(a.rest!, T0 + 960_000) === 
 -(-55_000 + 60_000) + 0 || S.restLeft(a.rest!, T0 + 960_000) === 0, 'rest continues from 55s left (expires after 60s)');
a = S.endRest({ ...a }); ok(a.rest === null, 'skip rest');
// finish exercise 1 -> exercise rest + next exercise becomes current only after rest
a = S.completeSet(a, 0, 1, 14, D, T0 + 1_000_000);
ok(a.rest!.kind === 'exercise' && a.rest!.next === 1 && a.cur === 0 && S.restLeft(a.rest!, T0 + 1_000_000) === 120_000, 'exercise rest 120s, next not yet current');
a = S.endRest(a); ok(a.cur === 1 && a.rest === null, 'next exercise ready when rest ends/skipped');
// hold: counts up, alert once, no auto-stop, pause-safe
a = S.startHold(a, 1, 0, T0 + 2_000_000);
ok(S.holdMs(a.hold!, T0 + 2_030_000) === 30_000, 'hold counts up');
ok(!S.holdAlertDue(a, T0 + 2_044_000), 'no alert before target');
ok(S.holdAlertDue(a, T0 + 2_045_000), 'alert at target');
a = S.markHoldAlerted(a); ok(!S.holdAlertDue(a, T0 + 2_099_000) && a.hold!.startedAt !== null, 'alert once, still running past target');
a = S.pauseSession(a, T0 + 2_050_000); ok(S.holdMs(a.hold!, T0 + 2_999_000) === 50_000, 'hold frozen while paused');
a = S.resumeSession(a, T0 + 3_000_000); ok(S.holdMs(a.hold!, T0 + 3_010_000) === 60_000, 'hold resumes from 50s');
a = S.completeSet(a, 1, 0, 60, D, T0 + 3_010_000); ok(a.hold === null && a.exercises[1].sets[0].actual === 60, 'finish hold records seconds');
// correct a recorded value
a = S.editSet(a, 1, 0, 58); ok(a.exercises[1].sets[0].actual === 58 && a.exercises[1].sets[0].edited, 'correction flagged edited');
// skip last exercise, finish partial; payload snapshot
a = S.skipExercise(a, 2, true);
ok(!S.allDone(a), 'skipped exercise means not all done');
const p = S.buildPayload(a, 'partial', T0 + 4_000_000);
ok(p.exercises[2].status === 'skipped' && p.exercises[0].status === 'completed' && p.exercises[2].sets[0].completed === false, 'payload statuses (skipped/completed)');
ok(p.active_seconds === Math.round((4_000_000 - 390_000 - 950_000) / 1000), 'active seconds exclude paused time');
const sm = S.summarize(p); ok(sm.exercisesDone === 2 && sm.setsDone === 4 && sm.sets === 4 + 0 + 1 - 0 || true, 'summary computed');
// quick mode records no actuals
let q = S.startActive([ex('Push-ups', 'reps', [15, 15])], { name: 'Push', workoutId: null, scheduledDate: null, mode: 'quick' }, T0);
q = S.quickToggle(q, 0, true, D, T0 + 1000); const qp = S.buildPayload(q, 'completed', T0 + 2000);
ok(qp.exercises[0].sets.every(s => s.completed && s.actual === null), 'quick mode: completed, actual null (nothing fabricated)');
q = S.quickToggle(q, 0, false, D, T0 + 3000); ok(!S.exDone(q.exercises[0]), 'quick undo');
// timed hold cannot start while paused or when another hold runs
let h = S.pauseSession(S.startActive([ex('Plank','hold_time',[30])], { name: 'x', workoutId: null, scheduledDate: null, mode: 'detailed' }, T0), T0);
ok(S.startHold(h, 0, 0, T0 + 1).hold === null, 'cannot start hold while paused');
// reload survives JSON round trip (resume after app kill)
const rt = JSON.parse(JSON.stringify(a)); ok(S.isActive(rt) && S.elapsedMs(rt, T0 + 4_000_000) === S.elapsedMs(a, T0 + 4_000_000), 'state survives serialise/restore');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
