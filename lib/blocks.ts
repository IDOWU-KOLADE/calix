// Workout blocks: reusable, named collections of exercises. A training day is an ordered list of blocks ("LEG A + CORE A").
// Pure helpers only (no network), shared by the weekly-structure editor, Home, the workout screen and the tests.
import type { Workout } from './workouts';
import type { WeeklyRoutine } from './routine';

export const MAX_BLOCKS = 6;
export const blockName = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();      // workout names are always UPPERCASE; exercise names are never changed
export const sameName = (a: string, b: string) => blockName(a) === blockName(b);
export const idsParam = (ids: string[]) => ids.join(',');                                   // /train?w=<id>,<id>
export const parseIds = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);

// A block can be assigned to a day only once it has exercises (create it and add its exercises under Manage Workouts first).
export const usable = (ws: Workout[]) => ws.filter(w => w.exercises.length > 0);
// Suggestions come ONLY from saved blocks that have exercises; blocks already chosen for this day are left out. Names that start with the text come first.
export function suggest(ws: Workout[], query: string, chosen: string[], limit = 8): Workout[] {
  const q = query.replace(/^\s*\+\s*/, '').trim().toUpperCase(); const avail = usable(ws).filter(w => !chosen.includes(w.id));
  const starts = avail.filter(w => blockName(w.name).startsWith(q)), inside = avail.filter(w => !starts.includes(w) && blockName(w.name).includes(q));
  return [...starts, ...inside].slice(0, limit);
}
export const exactBlock = (ws: Workout[], text: string) => { const n = blockName(text.replace(/^\s*\+\s*/, '')); return n ? ws.find(w => blockName(w.name) === n) : undefined; };
export const compositionName = (ids: string[], ws: Workout[]) => ids.map(id => ws.find(w => w.id === id)).filter((w): w is Workout => !!w).map(w => blockName(w.name)).join(' + ');
export const compositionOf = (ids: string[], ws: Workout[]) => ids.map(id => ws.find(w => w.id === id)).filter((w): w is Workout => !!w);

// One day in the editor. text = what is typed but not yet chosen.
export type DayDraft = { rest: boolean; ids: string[]; text: string };
export function dayProblem(d: DayDraft, ws: Workout[]): string | null {
  if (d.rest) return null;
  const t = d.text.replace(/^\s*\+\s*/, '').trim();
  if (t) { const hit = exactBlock(ws, t); if (!hit) return `“${blockName(t)}” is not a saved workout. Create it under Manage Workouts first, then pick it from the list.`; if (d.ids.includes(hit.id)) return `${blockName(hit.name)} is already in this day.`; if (hit.exercises.length === 0) return `${blockName(hit.name)} has no exercises yet. Add its exercises under Manage Workouts first.`; }
  if (d.ids.length + (t ? 1 : 0) === 0) return 'Pick a workout, or mark the day as Rest.';
  if (d.ids.length > MAX_BLOCKS) return `A day can combine at most ${MAX_BLOCKS} blocks.`;
  return null;
}
// What pressing Enter in the text box does. An EXACT match to a saved block always decides the outcome: it is picked, or refused with the reason
// (already in this day / no exercises yet / day is full). It is never replaced by a different suggestion. Only text that matches no saved block
// falls back to the first suggestion.
export function enterAction(d: DayDraft, ws: Workout[]): { pick?: Workout; message?: string } {
  const t = d.text.replace(/^\s*\+\s*/, '').trim(); if (!t) return {};
  const hit = exactBlock(ws, t);
  if (hit) {
    if (d.ids.includes(hit.id)) return { message: `${blockName(hit.name)} is already in this day.` };
    if (hit.exercises.length === 0) return { message: `${blockName(hit.name)} has no exercises yet. Add its exercises under Manage Workouts first.` };
    if (d.ids.length >= MAX_BLOCKS) return { message: `A day can combine at most ${MAX_BLOCKS} blocks.` };
    return { pick: hit };
  }
  const first = suggest(ws, t, d.ids)[0];
  return first ? { pick: first } : { message: `“${blockName(t)}” is not a saved workout. Create it under Manage Workouts first, then pick it from the list.` };
}
// Typing "+" confirms an exact name typed so far (an explicit act) and starts the next block.
export function applyPlus(d: DayDraft, ws: Workout[], typed: string): DayDraft {
  if (!typed.includes('+')) return { ...d, text: typed };
  const parts = typed.split('+'), last = parts.pop() ?? '', done = parts.map(p => p.trim()).filter(Boolean);
  let ids = d.ids, bad = '';
  for (const p of done) { const hit = exactBlock(ws, p); if (hit && hit.exercises.length > 0 && !ids.includes(hit.id) && ids.length < MAX_BLOCKS) ids = [...ids, hit.id]; else if (!hit || hit.exercises.length === 0) bad = bad ? bad : p; }
  return { ...d, ids, text: bad ? `${bad} + ${last}`.replace(/\s+\+\s*$/, ' +').trimStart() : last.trimStart() };
}
export const move = <T,>(a: T[], i: number, dir: -1 | 1): T[] => { const j = i + dir; if (j < 0 || j >= a.length) return a; const c = [...a]; [c[i], c[j]] = [c[j], c[i]]; return c; };
export const toDrafts = (r: WeeklyRoutine | null): DayDraft[] => (r ? r.map(d => d.kind === 'rest' ? { rest: true, ids: [], text: '' } : { rest: false, ids: d.blocks ?? [], text: d.blocks?.length ? '' : d.name }) : Array.from({ length: 7 }, () => ({ rest: false, ids: [], text: '' })));
export const fromDrafts = (ds: DayDraft[], ws: Workout[]): WeeklyRoutine => ds.map(d => { if (d.rest || !d.ids.length) return { kind: 'rest' as const }; return { kind: 'workout' as const, name: compositionName(d.ids, ws), blocks: d.ids }; });

// The routine as the app shows it: names always come from the CURRENT blocks (rename-proof), uppercase, missing blocks dropped.
export function resolveRoutine(r: WeeklyRoutine | null, ws: Workout[]): WeeklyRoutine | null {
  if (!r) return r;
  return r.map(d => {
    if (d.kind === 'rest') return d;
    if (!ws.length) return { ...d, name: blockName(d.name) };
    if (d.blocks?.length) { const ok = d.blocks.filter(id => ws.some(w => w.id === id)); return ok.length ? { kind: 'workout' as const, name: compositionName(ok, ws), blocks: ok } : { kind: 'rest' as const }; }
    const hit = ws.find(w => sameName(w.name, d.name));
    return hit ? { kind: 'workout' as const, name: blockName(hit.name), blocks: [hit.id] } : { ...d, name: blockName(d.name) };      // unmatched legacy name: shown, never silently dropped
  });
}
export const daysUsing = (r: WeeklyRoutine | null, id: string) => (r ?? []).flatMap((d, i) => (d.kind === 'workout' && d.blocks?.includes(id) ? [i] : []));
