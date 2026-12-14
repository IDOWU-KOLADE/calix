// CALIX workout engine (Phase 4). Pure state functions + device storage + Supabase calls.
// All timers are TIMESTAMPS: the display is computed from Date.now(), nothing counts ticks, so
// background throttling, locked screens and app restarts cannot make a timer drift.
import type { SupabaseClient } from '@supabase/supabase-js';
import { Exercise, MType, newId } from './workouts';

export type Mode = 'quick' | 'detailed';
export type System = 'physique' | 'skill';
// Snapshot of the skill context a drill was trained in. Saved WITH the finished session, so later edits to the skill never change history.
export type SkillRef = { skillId: string; skillName: string; stageName: string; drillId: string };
export type SetState = { target: number; actual: number | null; done: boolean; edited: boolean };
export type ExState = { id: string; name: string; type: MType; rest: number | null; info: string; note: string; skipped: boolean; sets: SetState[]; skill?: SkillRef; section?: string };
// Rest: running when endsAt !== null; frozen (paused) when endsAt === null, with `left` ms remaining. held says who froze it.
export type Rest = { endsAt: number | null; left: number; held: 'session' | 'user' | null; kind: 'set' | 'exercise'; next: number | null; label: string };
// Hold stopwatch: running when startedAt !== null; accum = ms already counted before the last (re)start.
export type Hold = { ex: number; set: number; startedAt: number | null; accum: number; alerted: boolean };
export type Active = {
  v: 1; system?: System; templateId?: string | null; blockIds?: string[]; clientId: string; workoutId: string | null; scheduledDate: string | null; localDate: string; name: string; mode: Mode;
  startedAt: number; pausedAt: number | null; pausedMs: number; cur: number; exercises: ExState[];
  rest: Rest | null; hold: Hold | null; notes: string; updatedAt: number;
};
export type Rests = { set: number; exercise: number };

// ---------- dates ----------
const p2 = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const weekStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h}:${p2(m)}:${p2(r)}` : `${m}:${p2(r)}`;
}

// ---------- building ----------
export function startActive(exercises: (Exercise & { skill?: SkillRef; section?: string })[], o: { name: string; workoutId: string | null; blockIds?: string[]; scheduledDate: string | null; mode: Mode; system?: System; templateId?: string | null }, now: number): Active {
  return {
    v: 1, system: o.system ?? 'physique', templateId: o.templateId ?? null, blockIds: o.blockIds, clientId: newId(), workoutId: o.workoutId, scheduledDate: o.scheduledDate, localDate: isoDate(new Date(now)), name: o.name, mode: o.mode,
    startedAt: now, pausedAt: null, pausedMs: 0, cur: 0, rest: null, hold: null, notes: '', updatedAt: now,
    exercises: exercises.map(e => ({ id: newId(), name: e.name, type: e.type, rest: e.rest, info: e.notes, note: '', skipped: false, skill: e.skill, section: e.section,
      sets: e.sets.map(t => ({ target: t, actual: null, done: false, edited: false })) })),
  };
}
export const isActive = (x: any): x is Active => x && x.v === 1 && typeof x.clientId === 'string' && Array.isArray(x.exercises) && typeof x.startedAt === 'number';

// ---------- queries ----------
export const elapsedMs = (a: Active, now: number) => Math.max(0, (a.pausedAt ?? now) - a.startedAt - a.pausedMs);
export const restLeft = (r: Rest, now: number) => (r.endsAt === null ? r.left : Math.max(0, r.endsAt - now));
export const holdMs = (h: Hold, now: number) => h.accum + (h.startedAt === null ? 0 : Math.max(0, now - h.startedAt));
export const setsDone = (e: ExState) => e.sets.filter(s => s.done).length;
export const exDone = (e: ExState) => e.sets.length > 0 && e.sets.every(s => s.done);
export type ExStatus = 'completed' | 'partial' | 'skipped' | 'pending';
export const exStatus = (e: ExState): ExStatus => exDone(e) ? 'completed' : setsDone(e) > 0 ? 'partial' : e.skipped ? 'skipped' : 'pending';
export const totals = (a: Active) => ({
  exercises: a.exercises.length, exercisesDone: a.exercises.filter(exDone).length,
  sets: a.exercises.reduce((n, e) => n + e.sets.length, 0), setsDone: a.exercises.reduce((n, e) => n + setsDone(e), 0),
});
export const allDone = (a: Active) => a.exercises.length > 0 && a.exercises.every(exDone);
const nextOpen = (a: Active, from: number): number | null => {          // next exercise (after `from`, wrapping) that still has work and was not skipped
  for (let i = 1; i <= a.exercises.length; i++) { const j = (from + i) % a.exercises.length; const e = a.exercises[j]; if (j !== from && !exDone(e) && !e.skipped) return j; }
  return null;
};
export const firstOpenSet = (e: ExState) => e.sets.findIndex(s => !s.done);

// ---------- session pause / resume ----------
export function pauseSession(a: Active, now: number): Active {
  if (a.pausedAt !== null) return a;
  const rest = a.rest && a.rest.endsAt !== null ? { ...a.rest, left: Math.max(0, a.rest.endsAt - now), endsAt: null, held: 'session' as const } : a.rest;
  const hold = a.hold && a.hold.startedAt !== null ? { ...a.hold, accum: holdMs(a.hold, now), startedAt: null } : a.hold;
  return { ...a, pausedAt: now, rest, hold, updatedAt: now };
}
export function resumeSession(a: Active, now: number): Active {
  if (a.pausedAt === null) return a;
  const rest = a.rest && a.rest.held === 'session' ? { ...a.rest, endsAt: now + a.rest.left, held: null } : a.rest;
  const hold = a.hold && a.hold.startedAt === null ? { ...a.hold, startedAt: now } : a.hold;
  return { ...a, pausedMs: a.pausedMs + (now - a.pausedAt), pausedAt: null, rest, hold, updatedAt: now };
}

// ---------- rest timer ----------
function beginRest(a: Active, secs: number, kind: Rest['kind'], next: number | null, label: string, now: number): Active {
  if (secs <= 0) return next !== null ? { ...a, cur: next, rest: null } : { ...a, rest: null };
  return { ...a, rest: { endsAt: now + secs * 1000, left: secs * 1000, held: null, kind, next, label }, updatedAt: now };
}
export function endRest(a: Active): Active { return a.rest ? { ...a, cur: a.rest.next ?? a.cur, rest: null } : a; }   // when an exercise rest ends, the next exercise becomes current
export function addRest(a: Active, secs: number, now: number): Active {
  const r = a.rest; if (!r) return a;
  return { ...a, rest: r.endsAt === null ? { ...r, left: r.left + secs * 1000 } : { ...r, endsAt: r.endsAt + secs * 1000 }, updatedAt: now };
}
export function pauseRest(a: Active, now: number): Active {
  const r = a.rest; if (!r || r.endsAt === null) return a;
  return { ...a, rest: { ...r, left: Math.max(0, r.endsAt - now), endsAt: null, held: 'user' }, updatedAt: now };
}
export function resumeRest(a: Active, now: number): Active {
  const r = a.rest; if (!r || r.endsAt !== null || a.pausedAt !== null) return a;
  return { ...a, rest: { ...r, endsAt: now + r.left, held: null }, updatedAt: now };
}

// ---------- sets and exercises ----------
const patchEx = (a: Active, i: number, f: (e: ExState) => ExState): Active => ({ ...a, exercises: a.exercises.map((e, j) => (j === i ? f(e) : e)) });
function afterWork(a: Active, i: number, d: Rests, now: number): Active {      // decide which rest (if any) follows work on exercise i
  const e = a.exercises[i];
  if (!exDone(e)) return beginRest(a, e.rest ?? d.set, 'set', null, `Next: set ${firstOpenSet(e) + 1} of ${e.name}`, now);
  const n = nextOpen(a, i);
  if (n === null) return { ...a, rest: null, updatedAt: now };               // nothing left: ready to finish
  return beginRest(a, d.exercise, 'exercise', n, `Next exercise: ${a.exercises[n].name}`, now);
}
export function completeSet(a: Active, i: number, s: number, value: number | null, d: Rests, now: number): Active {
  let n = patchEx(a, i, e => ({ ...e, skipped: false, sets: e.sets.map((x, k) => (k === s ? { ...x, actual: value, done: true, edited: false } : x)) }));
  if (n.hold && n.hold.ex === i && n.hold.set === s) n = { ...n, hold: null };
  return afterWork(n, i, d, now);
}
export function editSet(a: Active, i: number, s: number, value: number): Active {
  return patchEx(a, i, e => ({ ...e, sets: e.sets.map((x, k) => (k === s && x.done ? { ...x, actual: value, edited: true } : x)) }));
}
export function undoSet(a: Active, i: number, s: number): Active {
  return patchEx(a, i, e => ({ ...e, sets: e.sets.map((x, k) => (k === s ? { ...x, actual: null, done: false, edited: false } : x)) }));
}
export function quickToggle(a: Active, i: number, on: boolean, d: Rests, now: number): Active {   // Quick mode: whole exercise at once, no actuals recorded
  const n = patchEx(a, i, e => ({ ...e, skipped: false, sets: e.sets.map(x => ({ ...x, done: on, actual: null, edited: false })) }));
  return on ? afterWork({ ...n, rest: null }, i, d, now) : { ...n, rest: null };
}
export function skipExercise(a: Active, i: number, on: boolean): Active {
  const n = patchEx(a, i, e => ({ ...e, skipped: on }));
  if (!on) return n;
  const nx = nextOpen(n, i);
  return { ...n, cur: nx ?? n.cur, rest: null, hold: n.hold && n.hold.ex === i ? null : n.hold };
}
export const setExNote = (a: Active, i: number, note: string): Active => patchEx(a, i, e => ({ ...e, note }));
export const setMode = (a: Active, mode: Mode): Active => ({ ...a, mode });
export const goTo = (a: Active, i: number): Active => ({ ...a, cur: Math.min(Math.max(0, i), a.exercises.length - 1) });

// ---------- timed holds (stopwatch counting up; never auto-stops) ----------
export function startHold(a: Active, ex: number, set: number, now: number): Active {
  if (a.hold || a.pausedAt !== null) return a;
  return { ...a, rest: null, hold: { ex, set, startedAt: now, accum: 0, alerted: false }, updatedAt: now };
}
export const cancelHold = (a: Active): Active => ({ ...a, hold: null });
export const holdAlertDue = (a: Active, now: number) => {
  const h = a.hold; if (!h || h.alerted || h.startedAt === null) return false;
  const t = a.exercises[h.ex]?.sets[h.set]?.target ?? 0; return t > 0 && holdMs(h, now) >= t * 1000;
};
export const markHoldAlerted = (a: Active): Active => (a.hold ? { ...a, hold: { ...a.hold, alerted: true } } : a);

// ---------- saving ----------
export type SessionStatus = 'completed' | 'partial' | 'cancelled';
export type SessionPayload = {
  system?: System; template_id?: string | null; client_id: string; name: string; workout_id: string | null; block_ids?: string[]; scheduled_date: string | null; local_date: string;
  started_at: string; ended_at: string; active_seconds: number; status: SessionStatus; notes: string;
  exercises: { section?: string; skill_id?: string; skill_name?: string; stage_name?: string; drill_ref?: string; position: number; name: string; type: MType; status: 'completed' | 'incomplete' | 'skipped'; rest: number | null; notes: string;
    sets: { n: number; target: number; actual: number | null; completed: boolean; edited: boolean }[] }[];
};
export type PR = { skill?: string | null; name: string; type: string; value: number; previous: number };
export function buildPayload(a: Active, status: SessionStatus, now: number): SessionPayload {
  return {
    system: a.system ?? 'physique', template_id: a.templateId ?? null, client_id: a.clientId, name: a.name, workout_id: a.workoutId, block_ids: a.blockIds, scheduled_date: a.scheduledDate, local_date: a.localDate,
    started_at: new Date(a.startedAt).toISOString(), ended_at: new Date(now).toISOString(), active_seconds: Math.round(elapsedMs(a, now) / 1000), status, notes: a.notes.trim(),
    exercises: a.exercises.map((e, position) => ({
      position, name: e.name, type: e.type, rest: e.rest, notes: e.note.trim(), ...(e.section ? { section: e.section } : {}),
      ...(e.skill ? { skill_id: e.skill.skillId, skill_name: e.skill.skillName, stage_name: e.skill.stageName, drill_ref: e.skill.drillId } : {}),
      status: exDone(e) ? 'completed' : e.skipped && setsDone(e) === 0 ? 'skipped' : 'incomplete',
      sets: e.sets.map((s, k) => ({ n: k + 1, target: s.target, actual: s.done ? s.actual : null, completed: s.done, edited: s.edited })) })),
  };
}
export const summarize = (p: SessionPayload) => ({
  exercises: p.exercises.length, exercisesDone: p.exercises.filter(e => e.status === 'completed').length,
  sets: p.exercises.reduce((n, e) => n + e.sets.length, 0), setsDone: p.exercises.reduce((n, e) => n + e.sets.filter(s => s.completed).length, 0),
});

// ---------- device storage ----------
const rd = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const wr = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const readActive = (uid: string): Active | null => { const a = rd(`calix:active:${uid}`); return isActive(a) ? a : null; };
export const writeActive = (uid: string, a: Active) => wr(`calix:active:${uid}`, a);
export const clearActive = (uid: string) => { try { localStorage.removeItem(`calix:active:${uid}`); } catch {} };
export const readOutbox = (uid: string): SessionPayload[] => { const o = rd(`calix:outbox:${uid}`); return Array.isArray(o) ? o : []; };
export const writeOutbox = (uid: string, o: SessionPayload[]) => wr(`calix:outbox:${uid}`, o);
export const readFailed = (uid: string): SessionPayload[] => { const o = rd(`calix:outbox-failed:${uid}`); return Array.isArray(o) ? o : []; };
export const writeFailed = (uid: string, o: SessionPayload[]) => wr(`calix:outbox-failed:${uid}`, o);
export const readMode = (): Mode => (rd('calix:mode') === 'quick' ? 'quick' : 'detailed');
export const writeMode = (m: Mode) => wr('calix:mode', m);
export const clearSessionDeviceData = (uid: string) => ['active', 'outbox', 'outbox-failed', 'prior', 'sched', 'skills'].forEach(k => { try { localStorage.removeItem(`calix:${k}:${uid}`); } catch {} });

// ---------- previous performance ----------
export type Prior = { prev: { date: string; sets: number[] } | null; best: number | null };
// A drill is identified by its id (so records follow a rename); anything else by skill + name + type. Physique and skill keys never collide.
export const priorKey = (name: string, type: string, skill = '', drill = '', system: System = 'physique') =>
  drill ? `d:${drill}|${type}` : `${system}:${skill.trim().toLowerCase()}|${name.trim().toLowerCase()}|${type}`;
export type PriorItem = { name: string; type: MType; skill?: SkillRef; system?: System };
export const priorKeyOf = (e: PriorItem) => priorKey(e.name, e.type, e.skill?.skillName, e.skill?.drillId, e.system);
export async function fetchPrior(db: SupabaseClient, uid: string, items: PriorItem[]): Promise<Record<string, Prior>> {
  const cache: Record<string, Prior> = rd(`calix:prior:${uid}`) ?? {};
  if (items.length === 0) return cache;
  try {
    const { data, error } = await db.rpc('exercise_prior', { p_items: items.map(i => ({ name: i.name, mtype: i.type, system: i.system ?? 'physique', skill: i.skill?.skillName ?? '', drill: i.skill?.drillId ?? '' })) });
    if (error) throw error;
    for (const r of data as any[]) cache[priorKey(r.name, r.mtype, r.skill ?? '', r.drill ?? '', r.system ?? 'physique')] = { prev: r.prev ? { date: r.prev.date, sets: (r.prev.sets ?? []).map(Number) } : null, best: r.best === null ? null : Number(r.best) };
    wr(`calix:prior:${uid}`, cache);
  } catch { /* offline: use whatever the device last saw */ }
  return cache;
}

// ---------- Supabase calls ----------
export async function pushSession(db: SupabaseClient, p: SessionPayload): Promise<{ duplicate: boolean; prs: PR[] }> {
  const { data, error } = await db.rpc('save_workout_session', { p });
  if (error) throw error;
  return { duplicate: !!data?.duplicate, prs: (data?.prs ?? []).map((r: any) => ({ ...r, value: Number(r.value), previous: Number(r.previous) })) };
}
export async function pushActive(db: SupabaseClient, a: Active) {
  const { error } = await db.from('active_sessions').upsert({ system: a.system ?? 'physique', state: a, updated_at: new Date().toISOString() }, { onConflict: 'user_id,system' });
  if (error) throw error;
}
export async function fetchActive(db: SupabaseClient): Promise<Active | null> {
  const { data, error } = await db.from('active_sessions').select('state').order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data && isActive((data as any).state) ? (data as any).state : null;
}
export async function clearActiveCloud(db: SupabaseClient) {
  const { error } = await db.from('active_sessions').delete().in('system', ['physique', 'skill']); if (error) throw error;
}
export async function materialize(db: SupabaseClient, today: string) {
  const { error } = await db.rpc('materialize_physique', { p_today: today }); if (error) throw error;
}
export type DayStatus = 'scheduled' | 'in_progress' | 'completed' | 'partial' | 'cancelled' | 'skipped';
export type WeekMap = Record<string, { status: DayStatus; name: string; workoutId: string | null; templateId?: string | null; blocks?: string[] | null }>;     // keyed by yyyy-mm-dd
export async function fetchWeek(db: SupabaseClient, from: string, to: string, system: System = 'physique'): Promise<WeekMap> {
  let q = await db.from('scheduled_sessions').select('session_date,status,name,workout_id,skill_template_id,block_ids').eq('system', system).gte('session_date', from).lte('session_date', to);
  if (q.error) q = await db.from('scheduled_sessions').select('session_date,status,name,workout_id,skill_template_id').eq('system', system).gte('session_date', from).lte('session_date', to) as any;   // migration 010 not run yet
  const { data, error } = q; if (error) throw error;
  const m: WeekMap = {}; for (const r of data as any[]) m[r.session_date] = { status: r.status, name: r.name, workoutId: r.workout_id, templateId: r.skill_template_id, blocks: r.block_ids ?? null };
  return m;
}
export type Snapshot = { sessionsThisWeek: number; recentPR: { name: string; value: number; type: string; date: string } | null };
export async function fetchSnapshot(db: SupabaseClient, weekFrom: Date): Promise<Snapshot> {
  const [s, p] = await Promise.all([
    db.from('workout_sessions').select('id', { count: 'exact', head: true }).eq('system', 'physique').in('status', ['completed', 'partial']).gte('started_at', weekFrom.toISOString()),
    db.from('personal_records').select('subject_name,value,measurement_type,achieved_on').eq('system', 'physique').order('achieved_on', { ascending: false }).order('created_at', { ascending: false }).limit(1)]);
  if (s.error) throw s.error; if (p.error) throw p.error;
  const r = (p.data as any[])[0];
  return { sessionsThisWeek: s.count ?? 0, recentPR: r ? { name: r.subject_name, value: Number(r.value), type: r.measurement_type, date: r.achieved_on } : null };
}
export const readSched = (uid: string): { week: WeekMap; snapshot: Snapshot | null; weekOf: string } | null => rd(`calix:sched:${uid}`);
export const writeSched = (uid: string, v: { week: WeekMap; snapshot: Snapshot | null; weekOf: string }) => wr(`calix:sched:${uid}`, v);
