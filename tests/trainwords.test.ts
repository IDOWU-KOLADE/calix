// Wording of the training screens. Run: npx tsx tests/trainwords.test.ts
import { WORDS, withUnit, unitLabel, targetParts, targetLine } from '../components/train/words';
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
ok(withUnit(8, 'reps') === '8 reps' && withUnit(1, 'reps') === '1 rep', 'reps: 8 reps / 1 rep');
ok(withUnit(30, 'hold_time') === '30 seconds' && withUnit(1, 'hold_time') === '1 second', 'timed holds are written in seconds (30 seconds / 1 second), not "30 s"');
ok(withUnit(3, 'attempts') === '3 attempts' && withUnit(2, 'successful_attempts') === '2 successful attempts' && withUnit(12, 'distance') === '12 m' && withUnit(7, 'custom') === '7', 'attempts, successful attempts, distance and custom');
ok(WORDS.reps.ask.includes('reps') && WORDS.hold_time.ask.includes('seconds') && WORDS.attempts.ask.includes('attempts') && WORDS.distance.ask.includes('distance') && WORDS.custom.ask.length > 0, 'each measurement has its own "what did you actually..." question (no generic label)');
ok(Object.values(WORDS).every(w => /actually/i.test(w.ask) || /successful/.test(w.ask)), 'every question is about what you ACTUALLY did');
ok(unitLabel(1, 'reps') === 'rep' && unitLabel(5, 'reps') === 'reps' && unitLabel(45, 'hold_time') === 'seconds' && unitLabel(4, 'custom') === 'value', 'label under the number follows the value');
ok(targetParts([{ target: 8 }, { target: 8 }, { target: 8 }], 'reps').main === '8 reps' && targetParts([{ target: 8 }, { target: 8 }, { target: 6 }], 'reps').main === '8 / 8 / 6 reps' && targetParts([{ target: 30 }, { target: 30 }], 'hold_time').sets.startsWith('2 sets'), 'quick-mode target line');
ok(targetLine([{ target: 30 }, { target: 30 }], 'hold_time') === '2 sets of 30 seconds', 'Prepare target line');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
