// Wording for the training screens (UI text only). One place so Prepare, Active and the correction sheet always say the same thing.
import type { MType } from '@/lib/workouts';
export const WORDS: Record<MType, { unit: string; plural: string; ask: string; set: string }> = {
  reps: { unit: 'reps', plural: 'reps', ask: 'How many reps did you actually do?', set: 'reps' },
  hold_time: { unit: 'seconds', plural: 'seconds', ask: 'How many seconds did you actually hold?', set: 'seconds' },
  attempts: { unit: 'attempts', plural: 'attempts', ask: 'How many attempts did you actually make?', set: 'attempts' },
  successful_attempts: { unit: 'successful attempts', plural: 'successful attempts', ask: 'How many attempts were successful?', set: 'successful attempts' },
  distance: { unit: 'm', plural: 'metres', ask: 'What distance did you actually cover?', set: 'm' },
  custom: { unit: '', plural: 'value', ask: 'What did you actually record?', set: '' },
};
const ONE: Record<string, string> = { reps: 'rep', seconds: 'second', attempts: 'attempt', 'successful attempts': 'successful attempt', metres: 'metre' };
// the unit word for a number: 1 rep, 8 reps, 1 second, 30 seconds (m and custom values stay as they are)
export const unitFor = (v: number, t: MType) => { const u = WORDS[t].unit; return v === 1 && ONE[u] ? ONE[u] : u; };
// the word shown under the number you are recording: "reps" / "rep", "seconds" / "second", "metres" / "metre"
export const unitLabel = (v: number, t: MType) => { const p = WORDS[t].plural; return v === 1 ? ONE[p] ?? p : p; };
export const withUnit = (v: number, t: MType) => { const u = unitFor(v, t); return u ? `${v} ${u}` : `${v}`; };      // 8 reps · 30 seconds · 12 m
// For the quick-mode card: the number(s) to hit, and how many sets
export function targetParts(sets: { target: number }[], t: MType) {
  const u = WORDS[t].unit, same = sets.every(s => s.target === sets[0].target), n = sets.length;
  return { main: same ? withUnit(sets[0].target, t) : `${sets.map(s => s.target).join(' / ')}${u ? ' ' + u : ''}`, sets: `${n} ${n === 1 ? 'set' : 'sets'}${same && n > 1 ? ', the same each time' : ''}` };
}
// "3 sets of 8 reps", or "3 sets: 12 / 10 / 8 reps" when the targets differ
export function targetLine(sets: { target: number }[], t: MType) {
  const n = sets.length, u = WORDS[t].unit, same = sets.every(s => s.target === sets[0].target), sw = n === 1 ? 'set' : 'sets';
  return same ? `${n} ${sw} of ${sets[0].target}${u ? ' ' + u : ''}` : `${n} ${sw}: ${sets.map(s => s.target).join(' / ')}${u ? ' ' + u : ''}`;
}
