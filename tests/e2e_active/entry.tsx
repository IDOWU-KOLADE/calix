import React from 'react'; import { createRoot } from 'react-dom/client';
import ActiveWorkout from '@/components/train/Active';
import Prepare from '@/components/train/Prepare';
import Done from '@/components/train/Done';
import { startActive, completeSet, pauseSession, endRest, buildPayload, summarize } from '@/lib/session';
const ex = (id: string, name: string, type: any, sets: number[], rest: number | null = null, extra: any = {}) => ({ id, name, type, sets, rest, notes: '', ...extra });
const exercises = [ex('1', 'Push-ups', 'reps', [8, 8, 6], null, { notes: 'Chest to floor, elbows 45°' }), ex('2', 'Handstand hold', 'hold_time', [30, 30], 90), ex('3', 'Pull-ups', 'reps', [6, 5, 5], 120), ex('4', 'Dips', 'reps', [10, 8], 90)];
const sc = (location.hash || '#reps').slice(1);
const other = [ex('5', 'Muscle-up attempts', 'attempts', [3, 3]), ex('6', 'Handstand walk', 'distance', [5, 5]), ex('7', 'Odd metric', 'custom', [10])];
const NOW = 1_700_000_000_000; const defaults = { set: 90, exercise: 120 };
function make() {
  let a = startActive((sc === 'types' ? other : exercises) as any, { name: sc.startsWith('combined') ? 'LEG A + CORE A' : 'PUSH A', workoutId: 'w', scheduledDate: null, mode: sc.startsWith('quick') ? 'quick' : 'detailed' }, NOW - 8 * 60_000);
  if (sc === 'multi') { a = completeSet(a, 0, 0, 8, defaults, NOW - 5 * 60_000); a = endRest(a); a = completeSet(a, 0, 1, 7, defaults, NOW - 3 * 60_000); a = endRest(a); }
  if (sc === 'rest') { a = completeSet(a, 0, 0, 9, defaults, NOW - 20_000); }
  if (sc === 'hold') { a = { ...a, cur: 1 }; }
  if (sc === 'paused') { a = pauseSession(a, NOW - 60_000); }
  if (sc === 'alldone') { for (let k = 0; k < 3; k++) { a = completeSet(a, 0, k, [8, 9, 6][k], defaults, NOW - 20_000); if (k < 2) a = endRest(a); } }
  if (sc === 'combined') { a = { ...a, exercises: a.exercises.map((e: any, i: number) => ({ ...e, section: i < 2 ? 'LEG A' : 'CORE A' })) }; }
  return a;
}
const App = () => {
  const [a, setA] = React.useState<any>(make); const [now, setNow] = React.useState(NOW);
  (window as any).__a = a;
  if (sc === 'prepare' || sc === 'preparequick') return <Prepare title="PUSH A" when="Today" initial={exercises as any} defaults={defaults} prior={{}} recent={[]} mode0={sc === 'preparequick' ? 'quick' : 'detailed'} onBack={() => {}} onStart={() => {}} />;
  if (sc === 'done') { let f = startActive(exercises as any, { name: 'PUSH A', workoutId: 'w', scheduledDate: null, mode: 'detailed' }, NOW - 1_800_000); for (let k = 0; k < 3; k++) { f = completeSet(f, 0, k, [8, 9, 6][k], defaults, NOW - 900_000); f = endRest(f); } return <Done p={buildPayload(f, 'partial', NOW)} prs={[{ name: 'Push-ups', type: 'reps', value: 9, previous: 8 } as any]} sync="synced" />; }
  return <ActiveWorkout a={a} apply={(f: any) => setA((x: any) => f(x))} now={now} defaults={defaults} prior={{}} onFinish={() => {}} onDiscard={() => {}} onHome={() => {}} />;
};
createRoot(document.getElementById('r')!).render(<App />);
