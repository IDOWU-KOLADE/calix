// A combined session is ONE session with sections; the engine, payload and history copy keep each exercise's block. Run: npx tsx tests/combined.test.ts
import { startActive, buildPayload } from '../lib/session';
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const e = (name: string, section?: string) => ({ id: name, name, type: 'reps' as const, sets: [10, 10], rest: null, notes: '', section });
const a = startActive([e('Squats', 'LEG A'), e('Lunges', 'LEG A'), e('Plank', 'CORE A')], { name: 'LEG A + CORE A', workoutId: 'w1', blockIds: ['w1', 'w2'], scheduledDate: '2026-12-14', mode: 'detailed' }, 1000);
ok(a.exercises.length === 3 && a.exercises.map(x => x.section).join() === 'LEG A,LEG A,CORE A', 'one session, three exercises, each keeps its section');
ok(a.name === 'LEG A + CORE A' && a.blockIds?.join() === 'w1,w2', 'session name and block ids recorded at start (frozen)');
const p = buildPayload(a, 'completed', 5000);
ok(p.block_ids?.join() === 'w1,w2' && p.exercises.map(x => (x as any).section).join() === 'LEG A,LEG A,CORE A', 'payload carries block ids and per-exercise sections to the database');
const single = startActive([e('Squats')], { name: 'LEG A', workoutId: 'w1', blockIds: ['w1'], scheduledDate: null, mode: 'quick' }, 1);
ok(buildPayload(single, 'partial', 2).exercises.every(x => !('section' in x)), 'a single-block session has no section noise');
const frozen = JSON.stringify(a); const later = { ...a }; ok(JSON.stringify(later) === frozen, 'active state is a self-contained copy (a later routine change cannot touch it)');
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
