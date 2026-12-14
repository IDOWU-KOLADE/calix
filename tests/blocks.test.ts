// Workout blocks / weekly-structure logic (pure). Run: npx tsx tests/blocks.test.ts
import { enterAction, suggest, exactBlock, dayProblem, applyPlus, move, resolveRoutine, fromDrafts, toDrafts, compositionName, daysUsing, blockName, idsParam, parseIds } from '../lib/blocks';
import { upperName } from '../lib/workouts';
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const ex = (n: string) => ({ id: n, name: n, type: 'reps' as const, sets: [10], rest: null, notes: '' });
const W = (id: string, name: string, n = 1) => ({ id, name, notes: '', exercises: Array.from({ length: n }, (_, i) => ex('Ex ' + i)) });
const ws = [W('a', 'leg a', 3), W('b', 'Leg B'), W('c', 'CORE A', 2), W('d', 'push a', 0)];

ok(upperName('  push   day 1 ') === 'PUSH DAY 1' && blockName('core workout') === 'CORE WORKOUT', 'workout names are UPPERCASE and tidy');
ok(ex('Pull-ups').name === 'Pull-ups', 'exercise names keep their capitalisation (untouched)');
ok(suggest(ws, 'le', []).map(w => w.id).join() === 'a,b', 'typing LE suggests LEG A and LEG B, case-insensitive');
ok(suggest(ws, 'le', ['a']).map(w => w.id).join() === 'b', 'blocks already in the day are not suggested again');
ok(suggest(ws, 'zzz', []).length === 0, 'unknown text suggests nothing (only saved blocks are ever suggested)');
ok(suggest(ws, 'a', []).map(w => w.id).join() === 'a,c', 'matches inside names too (empty PUSH A is left out)');
const ws2 = [W('x', 'XLEG', 1), W('y', 'LEG X', 1)]; ok(suggest(ws2, 'leg', []).map(w => w.id).join() === 'y,x', 'names that START with the text come first');
ok(exactBlock(ws, 'leg a')?.id === 'a' && exactBlock(ws, 'LEG') === undefined, 'exact match is whole-name only');

const d0 = { rest: false, ids: [] as string[], text: '' };
ok(dayProblem({ ...d0, text: 'Legs X' }, ws)!.includes('Manage Workouts'), 'a nonexistent workout name is refused, with the reason');
ok(dayProblem(d0, ws) === 'Pick a workout, or mark the day as Rest.', 'an empty day must be a workout or Rest');
ok(dayProblem({ rest: true, ids: [], text: '' }, ws) === null, 'REST is valid');
ok(dayProblem({ rest: false, ids: ['a', 'c'], text: '' }, ws) === null, 'LEG A + CORE A is valid');
ok(dayProblem({ rest: false, ids: ['a'], text: 'leg a' }, ws)!.includes('already'), 'the same block twice in one day is refused');
let d = applyPlus(d0, ws, 'leg a +');
ok(d.ids.join() === 'a' && d.text === '', 'typing "+" after an exact name adds that block and starts the next');
d = applyPlus(d, ws, 'core a + push');
ok(d.ids.join() === 'a,c' && d.text === 'push', 'continues: LEG A + CORE A, now typing PUSH');
d = applyPlus(d0, ws, 'nope +'); ok(d.ids.length === 0 && d.text.toLowerCase().includes('nope'), '"+" after an unknown name does NOT add anything (error stays visible)');
ok(move(['a', 'b', 'c'], 0, 1).join() === 'b,a,c' && move(['a', 'b'], 0, -1).join() === 'a,b', 'reorder works and stops at the ends');

const routine: any = [{ kind: 'workout', name: 'x', blocks: ['a', 'c'] }, { kind: 'rest' }, { kind: 'workout', name: 'Push A' }, { kind: 'workout', name: 'old unknown' }, { kind: 'workout', name: 'q', blocks: ['gone'] }, { kind: 'rest' }, { kind: 'rest' }];
const r: any = resolveRoutine(routine, ws);
ok(r[0].name === 'LEG A + CORE A' && r[0].blocks.join() === 'a,c', 'a combined day shows the blocks joined with " + "');
ok(r[2].name === 'PUSH A' && r[2].blocks.join() === 'd', 'an older name-only day is matched to its block');
ok(r[3].name === 'OLD UNKNOWN' && !r[3].blocks, 'an unmatched older name is kept visible, never silently dropped');
ok(r[4].kind === 'rest', 'a day whose blocks were all deleted becomes a rest day');
const renamed = resolveRoutine(routine, [W('a', 'leg alpha', 1), W('c', 'core a', 1)]) as any;
ok(renamed[0].name === 'LEG ALPHA + CORE A', 'renaming a block updates every day that uses it');
ok(daysUsing(r, 'a').join() === '0' && daysUsing(r, 'zz').length === 0, 'days using a block');
ok(compositionName(['c', 'a'], ws) === 'CORE A + LEG A', 'order of blocks is the order chosen');
const back = fromDrafts(toDrafts(r), ws) as any; ok(back[0].blocks.join() === 'a,c' && back[1].kind === 'rest', 'editor drafts round-trip');
ok(idsParam(['a', 'b']) === 'a,b' && parseIds('a, b,,c').join() === 'a,b,c', 'train link ids round-trip');
// blocks without exercises cannot be assigned (create the workout and add its exercises under Manage Workouts first)
ok(suggest(ws, 'push', []).length === 0, 'a block with no exercises is never suggested');
ok(dayProblem({ rest: false, ids: [], text: 'push a' }, ws)!.includes('no exercises yet'), 'typing an empty block by name is refused with the reason');
ok(applyPlus(d0, ws, 'push a +').ids.length === 0, '"+" does not add an empty block');
ok(dayProblem({ rest: false, ids: ['d'], text: '' }, ws) === null, 'a day that already holds an empty block (older data) is not forced to change');
// REGRESSION: Enter on text that exactly matches a block must never pick a different suggestion
const ws3 = [W('a', 'LEG A', 2), W('ab', 'LEG AB', 2), W('e', 'LEG ABS', 0)];
ok(suggest(ws3, 'leg a', ['a'])[0]?.id === 'ab', 'setup: with LEG A already chosen, the first suggestion for "leg a" would be LEG AB');
const dup = enterAction({ rest: false, ids: ['a'], text: 'leg a' }, ws3);
ok(!dup.pick && !!dup.message && dup.message.includes('already in this day'), 'Enter on an already-selected exact name: nothing is picked and a duplicate message is shown');
const emptyHit = enterAction({ rest: false, ids: [], text: 'leg abs' }, ws3);
ok(!emptyHit.pick && !!emptyHit.message && emptyHit.message.includes('no exercises yet'), 'Enter on an exact name of an empty block: refused with the reason, not replaced by another block');
ok(enterAction({ rest: false, ids: [], text: 'leg a' }, ws3).pick?.id === 'a', 'Enter on an exact name that is not yet chosen picks that block (not LEG AB)');
ok(enterAction({ rest: false, ids: [], text: 'leg' }, ws3).pick?.id === 'a', 'Enter on partial text (no exact match) falls back to the first suggestion');
ok(!!enterAction({ rest: false, ids: [], text: 'zzz' }, ws3).message && !enterAction({ rest: false, ids: [], text: 'zzz' }, ws3).pick, 'Enter on unknown text: message, nothing picked');
ok(Object.keys(enterAction({ rest: false, ids: [], text: '  ' }, ws3)).length === 0, 'Enter on empty text does nothing');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
