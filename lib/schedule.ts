// CALIX Phase 6: schedule planning. Pure functions that decide WHAT moves where (and explain why something is not allowed),
// plus the two Supabase calls. The database re-checks every rule (same week, nothing lost or duplicated, finished sessions untouched,
// nothing placed on a past day), so a bug here can never damage data.
import type { SupabaseClient } from '@supabase/supabase-js';
import { DayStatus, System, addDays, isoDate } from './session';

export type SlotKind = 'row' | 'override' | 'template' | 'rest';
// One day of one system. kind: row = a saved session, override = a one-time move placed here, template = from the weekly routine, rest = nothing.
export type Slot = { date: string; kind: SlotKind; status: DayStatus | null; name: string | null; ref: string | null; blocks: string[] | null; rowId: string | null; movedFrom: string | null; movable: boolean; locked: boolean; overridden: boolean };
export type Content = { name: string; ref: string | null; movedFrom: string | null; blocks?: string[] | null };         // a session; "rest" is represented by null
export type Change = { date: string; content: Content | null };
export type Plan = { ok: true; kind: 'move' | 'swap' | 'shift'; changes: Change[] } | { ok: false; reason: string };
export type Day = { date: string; slot: Slot; content: Content | null };

export const parseSlots = (raw: any[]): Slot[] => raw.map(r => ({ date: r.date, kind: r.kind, status: r.status ?? null, name: r.name ?? null, ref: r.ref ?? null, blocks: Array.isArray(r.blocks) ? r.blocks : null, rowId: r.row_id ?? null,
  movedFrom: r.moved_from ?? null, movable: !!r.movable, locked: !!r.locked, overridden: !!r.overridden }));
export const hasSession = (s: Slot) => s.kind !== 'rest';
export const isClosed = (s: Slot) => s.kind === 'row' && (s.status === 'completed' || s.status === 'partial' || s.status === 'cancelled');
export const contentOf = (s: Slot): Content | null => hasSession(s) ? { name: s.name ?? 'Session', ref: s.ref, movedFrom: s.movedFrom, blocks: s.blocks } : null;
// A session that moves keeps remembering the day it was ORIGINALLY planned for; back on that day it is no longer "moved".
const relocate = (c: Content, from: string, to: string): Content => { const origin = c.movedFrom ?? from; return { ...c, movedFrom: origin === to ? null : origin }; };
const sameContent = (a: Content | null, b: Content | null) => (a === null && b === null) || (!!a && !!b && a.name === b.name && a.ref === b.ref && a.movedFrom === b.movedFrom);

const NOT_MOVABLE = (s: Slot) => isClosed(s) ? 'Finished sessions can’t be moved.' : s.locked ? 'A workout is in progress that day.' : !hasSession(s) ? 'There is no session on that day.' : !s.movable ? 'That session can’t be moved.' : '';
const by = (week: Slot[], date: string) => week.find(s => s.date === date);

export function planMove(week: Slot[], from: string, to: string, today: string): Plan {
  const a = by(week, from), b = by(week, to);
  if (!a || !b) return { ok: false, reason: 'Both days must be in the same week.' };
  if (from === to) return { ok: false, reason: 'Choose a different day.' };
  const bad = NOT_MOVABLE(a); if (bad) return { ok: false, reason: bad };
  if (to < today) return { ok: false, reason: 'That day has already passed.' };
  if (b.locked) return { ok: false, reason: 'A workout is in progress that day.' };
  if (hasSession(b)) return { ok: false, reason: 'That day already has a session. Swap with it or shift the later sessions.' };
  return { ok: true, kind: 'move', changes: [{ date: from, content: null }, { date: to, content: relocate(contentOf(a)!, from, to) }] };
}

export function planSwap(week: Slot[], d1: string, d2: string, today: string): Plan {
  const a = by(week, d1), b = by(week, d2);
  if (!a || !b) return { ok: false, reason: 'Both days must be in the same week.' };
  if (d1 === d2) return { ok: false, reason: 'Choose a different day.' };
  for (const s of [a, b]) { const bad = NOT_MOVABLE(s); if (bad) return { ok: false, reason: bad }; }
  if (d1 < today || d2 < today) return { ok: false, reason: 'A swap would put a session on a day that has already passed. Move the session to a free day instead.' };
  return { ok: true, kind: 'swap', changes: [{ date: d1, content: relocate(contentOf(b)!, d2, d1) }, { date: d2, content: relocate(contentOf(a)!, d1, d2) }] };
}

// Insert the session on the chosen day and push the sessions that were in the way one day later, one after another, until a free day absorbs the push.
// Nothing is ever dropped: if the push would run past Sunday, the plan is refused.
export function planShift(week: Slot[], from: string, to: string, today: string): Plan {
  const a = by(week, from), b = by(week, to); if (!a || !b) return { ok: false, reason: 'Both days must be in the same week.' };
  if (from === to) return { ok: false, reason: 'Choose a different day.' };
  const bad = NOT_MOVABLE(a); if (bad) return { ok: false, reason: bad };
  if (to < today) return { ok: false, reason: 'That day has already passed.' };
  const before = new Map<string, Content | null>(week.map(s => [s.date, contentOf(s)])), after = new Map(before);
  after.set(from, null);
  let carry: { c: Content; at: string } | null = { c: contentOf(a)!, at: from }, i = week.findIndex(s => s.date === to);
  for (; carry && i < week.length; i++) {
    const slot = week[i]; if (isClosed(slot) || slot.locked) return { ok: false, reason: slot.locked ? 'A workout is in progress that day.' : 'A finished session is in the way.' };
    const prev: Content | null = slot.date === from ? null : after.get(slot.date) ?? null;
    if (prev && !slot.movable) return { ok: false, reason: 'A session later in the week can’t be moved.' };
    after.set(slot.date, relocate(carry.c, carry.at, slot.date));
    carry = prev ? { c: prev, at: slot.date } : null;
  }
  if (carry) return { ok: false, reason: 'There isn’t enough room left this week to shift the later sessions. Swap instead, or move one to a free day.' };
  const changes: Change[] = week.filter(s => !sameContent(before.get(s.date) ?? null, after.get(s.date) ?? null)).map(s => ({ date: s.date, content: after.get(s.date) ?? null }));
  return { ok: true, kind: 'shift', changes };
}

// The whole week as it would look after a plan (used for the before/after preview).
export function applyPlan(week: Slot[], changes: Change[]): Day[] {
  const m = new Map(changes.map(c => [c.date, c.content]));
  return week.map(s => ({ date: s.date, slot: s, content: m.has(s.date) ? m.get(s.date)! : contentOf(s) }));
}
// Missed session: the earliest free day from today on, in the same week. null = nothing suitable, so it stays Skipped.
export function suggestDay(week: Slot[], missed: string, today: string): string | null {
  const s = week.find(x => x.date >= today && x.date !== missed && x.kind === 'rest' && !x.locked); return s ? s.date : null;
}
// "Update my routine" is only offered for a plain move or swap (exactly two days), never for a shift.
export const canUpdateRoutine = (p: Plan) => p.ok && p.kind !== 'shift' && p.changes.length === 2;
// Fixed English labels (browser locale formats differ, for example "9 Wed" in some regions)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const parts = (iso: string) => { const d = new Date(iso + 'T00:00'); return { wd: WEEKDAYS[(d.getDay() + 6) % 7], day: d.getDate(), month: MONTHS[d.getMonth()], year: d.getFullYear() }; };
export const fmtWeekday = (iso: string) => parts(iso).wd.slice(0, 3);
export const fmtDayNum = (iso: string) => String(parts(iso).day);
export const fmtShort = (iso: string) => `${fmtWeekday(iso)} ${fmtDayNum(iso)}`;                                           // Wed 9
export const fmtLong = (iso: string) => { const p = parts(iso); return `${p.wd} ${p.day} ${p.month}`; };                  // Wednesday 9 December
export const fmtRange = (startIso: string) => { const a = parts(startIso), b = parts(isoDate(addDays(new Date(startIso + 'T00:00'), 6))); return `${a.day} ${a.month.slice(0, 3)} – ${b.day} ${b.month.slice(0, 3)} ${b.year}`; };   // 7 Dec – 13 Dec 2026
export const weekdayOf = (iso: string) => (new Date(iso + 'T00:00').getDay() + 6) % 7;
export const weekStartOf = (iso: string) => isoDate(addDays(new Date(iso + 'T00:00'), -weekdayOf(iso)));

// ---------- Supabase ----------
export async function fetchScheduleWeek(db: SupabaseClient, system: System, startIso: string, todayIso: string): Promise<Slot[]> {
  const { data, error } = await db.rpc('schedule_week', { p_system: system, p_start: startIso, p_today: todayIso }); if (error) throw error; return parseSlots(data as any[]).map(x => (system === 'physique' && x.name ? { ...x, name: x.name.toUpperCase() } : x));      // workout names are always shown in UPPERCASE
}
export async function applyScheduleChanges(db: SupabaseClient, system: System, todayIso: string, changes: Change[], permanent: boolean): Promise<void> {
  const p_changes = changes.map(c => ({ date: c.date, kind: c.content ? 'session' : 'rest', ref: c.content?.ref ?? null, blocks: c.content?.blocks ?? null, name: c.content?.name ?? null, moved_from: permanent ? null : c.content?.movedFrom ?? null }));
  const { error } = await db.rpc('apply_schedule_changes', { p_system: system, p_today: todayIso, p_changes, p_permanent: permanent }); if (error) throw error;
}
