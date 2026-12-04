// Unit tests for lib/stats.ts. Run: npx tsx tests/stats.test.ts
import { consistency, combine, periodRange, weeklyBars, buildSubjects, toDisplay, toMetric, suggestMilestones, mondayOf, plusDays, fmtDate, MIN_PLANNED, DatedRow, SessionRow, ExRow } from '../lib/stats';
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const T = '2026-12-09';   // Wednesday
const r = (date: string, status: any, resched: string | null = null, system: any = 'physique'): DatedRow => ({ system, date, status, rescheduledFrom: resched, name: 'x' });
ok(mondayOf(T) === '2026-12-07' && plusDays(T, -3) === '2026-12-06' && fmtDate(T) === 'Wed 9 Dec', 'date helpers and fixed English labels');
// week Mon 7 .. Sun 13 : Mon completed, Tue partial, Wed (today) still waiting, Thu/Fri/Sun future
const wk = [r('2026-12-07', 'completed'), r('2026-12-08', 'partial'), r('2026-12-09', 'scheduled'), r('2026-12-10', 'scheduled')];
let c = consistency(wk, '2026-12-07', '2026-12-13', T);
ok(c.planned === 2 && c.completed === 1 && c.partial === 1 && c.upcoming === 2 && c.rate === null && !c.enough, 'today waiting and future days are Upcoming, not planned; too little data gives no percentage');
const mix = [r('2026-12-01', 'completed'), r('2026-12-02', 'completed'), r('2026-12-03', 'partial'), r('2026-12-04', 'cancelled'), r('2026-12-05', 'skipped'), r('2026-12-06', 'completed', '2026-12-05'), r('2026-12-08', 'skipped', '2026-12-07')];
c = consistency(mix, '2026-12-01', '2026-12-09', T);
ok(c.planned === 7 && c.completed === 3 && c.partial === 1 && c.cancelled === 1 && c.missed === 2 && c.rescheduled === 2, 'every status counted once: planned 7 = completed 3 + partial 1 + cancelled 1 + missed 2');
ok(c.rate === 43, 'rate = completed / planned = 3/7 = 43% (partial, cancelled, missed are not completed)');
ok(c.planned === c.completed + c.partial + c.cancelled + c.missed, 'breakdown always adds up to planned');
ok(consistency([r('2026-12-02', 'completed'), r('2026-12-03', 'completed'), r('2026-12-04', 'completed')], '2026-12-01', T, T).rate === 100 && MIN_PLANNED === 3, 'exactly the minimum shows a percentage');
ok(consistency([r('2026-12-02', 'scheduled')], '2026-12-01', T, T).planned === 0, 'a past row still marked scheduled is never counted as planned (the database turns it into Skipped)');
ok(consistency(mix, '2026-12-03', '2026-12-04', T).planned === 2, 'only rows inside the period count');
const ph = [r('2026-12-01', 'completed'), r('2026-12-02', 'completed'), r('2026-12-03', 'skipped')], sk = [r('2026-12-01', 'completed', null, 'skill'), r('2026-12-02', 'skipped', null, 'skill'), r('2026-12-03', 'skipped', null, 'skill')];
const a = consistency(ph, '2026-12-01', T, T), b = consistency(sk, '2026-12-01', T, T), both = combine(a, b);
ok(a.rate === 67 && b.rate === 33 && both.planned === 6 && both.completed === 3 && both.rate === 50, 'physique and skill are separate; combined is the sum (3 of 6 = 50%)');
ok(periodRange('week', T).from === '2026-12-07' && periodRange('week', T).to === '2026-12-13' && periodRange('four', T).from === '2026-11-12' && periodRange('month', T).from === '2026-12-01', 'period ranges');
const bars = weeklyBars(mix, T, 2); ok(bars.length === 2 && bars[0].planned === 6 && bars[0].completed === 3 && bars[1].planned === 1 && bars[1].completed === 0, 'weekly bars per Monday-to-Sunday week (30 Nov week: 6 planned 3 completed; 7 Dec week: 1 planned)');
// subjects
const ex = (name: string, type: any, sets: (number | null)[], opt: Partial<ExRow> = {}): ExRow => ({ id: name + sets.join(), name, type, status: 'completed', position: 0, notes: '', skill: null, stage: null, skillRef: null, drillRef: null, rest: null, sets: sets.map((v, i) => ({ id: 's' + i, n: i + 1, target: 10, actual: v, done: true, edited: false, rest: null })), ...opt });
const ses = (id: string, date: string, system: any, exs: ExRow[]): SessionRow => ({ id, system, name: 'S', status: 'completed', startedAt: date + 'T10:00:00Z', endedAt: null, activeSeconds: 600, notes: '', date, scheduledDate: date, rescheduledFrom: null, exercises: exs });
const all = [ses('1', '2026-12-01', 'physique', [ex('Push-ups', 'reps', [12, 10, 8])]), ses('2', '2026-12-05', 'physique', [ex('push-ups', 'reps', [14, 11, 9]), ex('Push-ups', 'hold_time', [30])]),
  ses('3', '2026-12-02', 'skill', [ex('Hold', 'hold_time', [20, 25], { skill: 'Handstand', drillRef: 'd1', stage: 'Wall' })]), ses('4', '2026-12-06', 'skill', [ex('Hold', 'hold_time', [null], { skill: 'Handstand', drillRef: 'd1', stage: 'Wall' })])];
const ph2 = buildSubjects(all, 'physique');
ok(ph2.length === 2, 'same name different measurement type is a different subject (reps vs hold time)');
const pu = ph2.find(s => s.type === 'reps')!; ok(pu.sessions === 2 && pu.best === 14 && pu.latest === 14 && pu.points[0].best === 12, 'name matching is case-insensitive; best is the best SINGLE set (12/10/8 gives 12, never 30)');
const sk2 = buildSubjects(all, 'skill'); ok(sk2.length === 1 && sk2[0].best === 25 && sk2[0].noNumbers === 1 && sk2[0].points.length === 1, 'skill subjects are separate; quick-mode (no numbers) is counted but never invented into a value');
ok(buildSubjects(all, 'skill').every(s => s.system === 'skill') && ph2.every(s => s.system === 'physique'), 'physique and skill never mix');
// units
ok(toDisplay('weight', 80, 'imperial') === 176.4 && toDisplay('waist', 90, 'imperial') === 35.4 && toDisplay('weight', 80, 'metric') === 80, 'metric to imperial display');
ok(Math.abs(toMetric('weight', 176.4, 'imperial') - 80.01) < 0.02 && toMetric('waist', 35.4, 'imperial') === 89.92, 'imperial entry stored as metric');
const rt = toMetric('weight', toDisplay('weight', 72.5, 'imperial'), 'imperial'); ok(Math.abs(rt - 72.5) < 0.06, 'round trip within display rounding');
// suggestions
const sg = suggestMilestones({ stageAchievements: [{ skill: 'Handstand', stage: 'Wall hold', date: '2026-12-01' }], records: [{ subject: 'Push-ups', value: 14, unit: ' reps', date: '2026-12-05', system: 'physique' }, { subject: 'Old', value: 5, unit: '', date: '2026-01-01', system: 'physique' }], existingTitles: [], dismissed: [], today: T });
ok(sg.length === 2 && sg[0].title === 'Handstand: reached Wall hold', 'suggestions come from real stages and recent records only (old records ignored)');
ok(suggestMilestones({ stageAchievements: [{ skill: 'Handstand', stage: 'Wall hold', date: '2026-12-01' }], records: [], existingTitles: ['handstand: reached wall hold'], dismissed: [], today: T }).length === 0, 'an accepted milestone is not suggested again');
ok(suggestMilestones({ stageAchievements: [{ skill: 'A', stage: 'B', date: '2026-12-01' }], records: [], existingTitles: [], dismissed: ['stage|A: reached B|2026-12-01'], dismissed2: 0 } as any).length === 0, 'a dismissed suggestion stays dismissed');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
