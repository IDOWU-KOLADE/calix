// Routine PDF: day-by-day breakdown. Writes /tmp/routine_pdf/*.pdf and a JSON of what every day must contain; tests/pdf_check.py then reads the PDFs back.
// Run: npx tsx tests/pdf_routine.test.ts && python3 tests/pdf_check.py
import { buildDayPlan, physiquePdf, skillPdf } from '../lib/routinePdf';
import { resolveRoutine } from '../lib/blocks';
import { mkdirSync, writeFileSync } from 'fs';
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const ex = (name: string, type: any, sets: number[], rest: number | null, notes = '') => ({ id: name, name, type, sets, rest, notes });
const W = (id: string, name: string, notes: string, exercises: any[]) => ({ id, name, notes, exercises });
const ws: any[] = [
  W('pa', 'push a', 'Warm up shoulders for 5 minutes.', [ex('Push-ups', 'reps', [12, 10, 8], null, 'Slow tempo'), ex('Pike push-ups', 'reps', [8, 8, 6], 90), ex('Dips', 'reps', [10, 8, 8], 120, 'Full depth'), ex('Handstand hold', 'hold_time', [20, 20, 15], 60)]),
  W('la', 'LEG A', '', [ex('Squats', 'reps', [15, 15, 12], 90), ex('Lunges', 'reps', [10, 10, 10], 60), ex('Calf Raises', 'reps', [20, 20], null)]),
  W('ca', 'Core A', '', [ex('Hanging Leg Raises', 'reps', [10, 8, 8], 60), ex('Plank', 'hold_time', [45, 45], 45), ex('L-Sit', 'hold_time', [10, 10, 10], 60, 'Keep legs straight')]),
  W('pu', 'PULL A', '', [ex('Pull-ups', 'reps', [6, 5, 5], 120), ex('Rows', 'reps', [10, 10, 10], 90)]),
  W('cb', 'CORE B', '', [ex('Russian twists', 'reps', [20, 20], 45), ex('Hollow hold', 'hold_time', [30, 30], 45)]),
  W('lb', 'LEG B', '', [ex('Bulgarian split squat', 'reps', [10, 10], 90), ex('Glute bridge', 'reps', [15, 15], 60)]),
  W('pb', 'PUSH B', 'Finish with a shoulder stretch.', Array.from({ length: 7 }, (_, i) => ex('Push accessory ' + (i + 1), 'reps', [12, 12, 10], 60, i === 3 ? 'x'.repeat(260) : ''))),
  W('pl', 'PULL B', '', Array.from({ length: 7 }, (_, i) => ex('Pull accessory ' + (i + 1), 'reps', [8, 8, 8], 75))),
];
const day = (...ids: string[]): any => ({ kind: 'workout', name: 'x', blocks: ids });
const raw: any = [day('pa'), day('la', 'ca'), day('pu', 'cb', 'lb'), { kind: 'rest' }, day('pa', 'ca'), day('la', 'ca', 'pb', 'pl'), { kind: 'rest' }];
const routine: any = resolveRoutine(raw, ws);
const plan = buildDayPlan(routine, ws);

ok(plan[0].title === 'PUSH A' && plan[0].sections.length === 1 && plan[0].sections[0].exercises.length === 4, 'one block: PUSH A with its 4 exercises');
ok(plan[1].title === 'LEG A + CORE A' && plan[1].sections.map(s => s.name).join() === 'LEG A,CORE A' && plan[1].sections[0].exercises.length === 3 && plan[1].sections[1].exercises.length === 3, 'two combined blocks: LEG A then CORE A, 3 + 3 exercises');
ok(plan[2].title === 'PULL A + CORE B + LEG B' && plan[2].sections.map(s => s.exercises.length).join() === '2,2,2', 'three combined blocks keep the structure order (PULL A, CORE B, LEG B)');
ok(plan[3].rest && plan[3].sections.length === 0 && plan[6].rest, 'rest days have no exercises');
ok(plan[0].sections[0].exercises.map(e => e.name).join() === plan[4].sections[0].exercises.map(e => e.name).join() && plan[4].title === 'PUSH A + CORE A', 'PUSH A is resolved in full on both Monday and Friday');
ok(plan[1].sections[1].exercises.map(e => e.name).join() === plan[4].sections[1].exercises.map(e => e.name).join(), 'CORE A is resolved in full on Tuesday, Friday and Saturday');
ok(plan[5].sections.map(s => s.name).join() === 'LEG A,CORE A,PUSH B,PULL B', 'four blocks on Saturday, order preserved');
ok(plan[1].sections[0].exercises.map(e => e.name).join() === 'Squats,Lunges,Calf Raises', 'exercise order inside a block is preserved');
const legacy = buildDayPlan([{ kind: 'workout', name: 'LEG A' }, { kind: 'workout', name: 'NOT SAVED' }, ...Array(5).fill({ kind: 'rest' })] as any, ws);
ok(legacy[0].sections[0].exercises.length === 3 && legacy[1].missing === 'NOT SAVED' && legacy[1].sections.length === 0, 'older name-only day is matched; an unknown name lists nothing (no invented exercises)');

mkdirSync('/tmp/routine_pdf', { recursive: true });
writeFileSync('/tmp/routine_pdf/all.pdf', physiquePdf(routine, ws, 'all'));
writeFileSync('/tmp/routine_pdf/one.pdf', physiquePdf(routine, ws, 'la'));
writeFileSync('/tmp/routine_pdf/empty.pdf', physiquePdf(null, [], 'all'));
writeFileSync('/tmp/routine_pdf/expected.json', JSON.stringify(plan.map(p => ({ day: p.day.toUpperCase(), rest: p.rest, title: p.title, sections: p.sections.map(s => ({ name: s.name, exercises: s.exercises.map(e => e.name) })) }))));
// ---- titles with the person's saved name ----
const sk: any = { skills: [{ id: 's1', name: 'Handstand', notes: '', archived: false, currentStageId: null, stages: [{ id: 'g1', name: 'Wall plank', achievedOn: null, notes: '' }], drills: [{ id: 'd1', name: 'Wall hold', type: 'hold_time', sets: 3, target: 30, rest: null, notes: '' }] }], templates: [{ id: 't1', name: 'Skill A', drillIds: ['d1'] }], plan: ['t1', null, null, null, null, null, null] };
for (const [tag, nm] of [['named', 'SKOLADE'], ['mixed', 'Ada Lovelace-Okafor'], ['none', null], ['blank', '   ']] as const) {
  writeFileSync(`/tmp/routine_pdf/${tag}_phys.pdf`, physiquePdf(routine, ws, 'all', nm));
  writeFileSync(`/tmp/routine_pdf/${tag}_one.pdf`, physiquePdf(routine, ws, 'la', nm));
  writeFileSync(`/tmp/routine_pdf/${tag}_skprog.pdf`, skillPdf(sk, 'progression', nm));
  writeFileSync(`/tmp/routine_pdf/${tag}_sktrain.pdf`, skillPdf(sk, 'training', nm));
}
import { namedTitle } from '../lib/routinePdf';
ok(namedTitle('SKOLADE', 'Physique Routine', 'Physique routine') === "SKOLADE's Physique Routine" && namedTitle('Ada Lovelace-Okafor', 'Skills Routine', 'x') === "Ada Lovelace-Okafor's Skills Routine", 'title keeps the name exactly as typed (capitals, spaces, hyphen)');
ok(namedTitle(null, 'Physique Routine', 'Physique routine') === 'Physique routine' && namedTitle('   ', 'Physique Routine', 'Physique routine') === 'Physique routine' && namedTitle(undefined, 'Physique Routine', 'Generic') === 'Generic', 'no name (empty, blank or missing): the existing generic title');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
