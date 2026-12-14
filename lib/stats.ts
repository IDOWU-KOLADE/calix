// CALIX Phase 7: pure logic for History and Progress (no network, no React) so every rule can be unit-tested.
// Everything here is computed from REAL saved rows. Nothing is estimated or invented.
import type { MType } from './workouts';
export type Sys = 'physique' | 'skill';
export type SetRow = { id: string; n: number; target: number | null; actual: number | null; done: boolean; edited: boolean; rest: number | null };
export type ExRow = { section?: string | null; id: string; name: string; type: MType; status: string; position: number; notes: string; skill: string | null; stage: string | null; skillRef: string | null; drillRef: string | null; rest: number | null; sets: SetRow[] };
export type SessionStatus = 'completed' | 'partial' | 'cancelled';
export type SessionRow = { id: string; system: Sys; name: string; status: SessionStatus; startedAt: string; endedAt: string | null; activeSeconds: number | null; notes: string; date: string; scheduledDate: string | null; rescheduledFrom: string | null; exercises: ExRow[] };
export type DatedStatus = 'scheduled' | 'in_progress' | 'completed' | 'partial' | 'cancelled' | 'skipped';
export type DatedRow = { system: Sys; date: string; status: DatedStatus; rescheduledFrom: string | null; name: string };

// ---------- dates (all local, ISO yyyy-mm-dd, same helpers style as lib/session.ts) ----------
const p2 = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const parse = (s: string) => new Date(s + 'T00:00');
export const plusDays = (s: string, n: number) => { const d = parse(s); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
export const mondayOf = (s: string) => { const d = parse(s); return plusDays(s, -((d.getDay() + 6) % 7)); };
export const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Fixed English labels: some browser locales print "9 Wed" (a Phase 6 lesson).
export const fmtDate = (s: string) => { const d = parse(s); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
export const fmtDateY = (s: string) => `${fmtDate(s)} ${parse(s).getFullYear()}`;
export const monthLabel = (s: string) => { const d = parse(s); return `${['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]} ${d.getFullYear()}`; };
export const localDate = (ts: string) => iso(new Date(ts));

// ---------- consistency ----------
// DEFINITION (agreed with the owner):  completion rate = completed / planned, rest days excluded (they never create a row).
//  planned  = dated sessions that are DUE: date up to today and no longer waiting (status completed, partial, cancelled or skipped).
//             Today's session still waiting ("scheduled") and future days are NOT planned yet: they are shown as "Upcoming".
//  completed = status 'completed' only.  Partly done and cancelled are NOT completed.  Missed (skipped) is NOT completed.
//  rescheduled = a counted session that was moved from another day. It counts in the day it ended up on, once, by its own status.
//                (A skipped session that was moved away no longer exists as a row, so it is never counted twice.)
//  Extra sessions (workouts done with no plan, e.g. on a rest day) are shown separately and never change the rate.
export const MIN_PLANNED = 3;                       // below this a percentage would mislead
export type Consistency = { planned: number; completed: number; partial: number; cancelled: number; missed: number; rescheduled: number; upcoming: number; rate: number | null; enough: boolean; perWeek: number };
export function consistency(rows: DatedRow[], from: string, to: string, today: string): Consistency {
  const c: Consistency = { planned: 0, completed: 0, partial: 0, cancelled: 0, missed: 0, rescheduled: 0, upcoming: 0, rate: null, enough: false, perWeek: 0 };
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const waiting = r.status === 'scheduled' || r.status === 'in_progress';
    if (waiting) { if (r.date >= today) c.upcoming++; continue; }          // a past 'scheduled' row is turned into Skipped by the database; never count it as planned here
    if (r.date > today) continue;
    c.planned++;
    if (r.status === 'completed') c.completed++; else if (r.status === 'partial') c.partial++; else if (r.status === 'cancelled') c.cancelled++; else if (r.status === 'skipped') c.missed++;
    if (r.rescheduledFrom) c.rescheduled++;
  }
  c.enough = c.planned >= MIN_PLANNED; c.rate = c.enough ? Math.round((100 * c.completed) / c.planned) : null;
  const endDay = to < today ? to : today, days = Math.max(1, diffDays(from, endDay) + 1); c.perWeek = Math.round((c.completed / (days / 7)) * 10) / 10;
  return c;
}
export type Period = 'week' | 'four' | 'month';
export const periodRange = (p: Period, today: string): { from: string; to: string; label: string } => {
  if (p === 'week') { const m = mondayOf(today); return { from: m, to: plusDays(m, 6), label: 'This week' }; }
  if (p === 'four') return { from: plusDays(today, -27), to: today, label: 'Last 4 weeks' };
  return { from: today.slice(0, 8) + '01', to: today, label: 'This month' };
};
export const combine = (a: Consistency, b: Consistency): Consistency => {
  const c = { planned: a.planned + b.planned, completed: a.completed + b.completed, partial: a.partial + b.partial, cancelled: a.cancelled + b.cancelled, missed: a.missed + b.missed, rescheduled: a.rescheduled + b.rescheduled, upcoming: a.upcoming + b.upcoming, perWeek: Math.round((a.perWeek + b.perWeek) * 10) / 10 };
  const enough = c.planned >= MIN_PLANNED; return { ...c, enough, rate: enough ? Math.round((100 * c.completed) / c.planned) : null };
};
export const extraSessions = (sessions: SessionRow[], sys: Sys | 'all', from: string, to: string) => sessions.filter(s => (sys === 'all' || s.system === sys) && !s.scheduledDate && s.status === 'completed' && s.date >= from && s.date <= to).length;
export function weeklyBars(rows: DatedRow[], today: string, weeks = 8) {      // completed vs planned, oldest week first
  const m0 = mondayOf(today); const out: { label: string; planned: number; completed: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) { const from = plusDays(m0, -7 * i), c = consistency(rows, from, plusDays(from, 6), today); out.push({ label: fmtDate(from).slice(4), planned: c.planned, completed: c.completed }); }
  return out;
}

// ---------- subjects and series (only EQUIVALENT exercises are compared: same measurement type, same drill or same name + skill) ----------
export const subjectKey = (sys: Sys, e: ExRow) => `${sys}|${e.type}|${e.drillRef ? 'd:' + e.drillRef : 'n:' + e.name.trim().toLowerCase() + '|' + (e.skill ?? '').trim().toLowerCase()}`;
export type Point = { date: string; best: number; sets: (number | null)[]; done: number; total: number; sessionId: string; stage: string | null; notes: string };
export type Subject = { key: string; system: Sys; type: MType; label: string; skill: string | null; drill: string; sessions: number; last: string; points: Point[]; best: number | null; latest: number | null; noNumbers: number };
export function buildSubjects(sessions: SessionRow[], sys: Sys): Subject[] {
  const map = new Map<string, Subject>();
  for (const s of [...sessions].filter(x => x.system === sys).sort((a, b) => a.date.localeCompare(b.date) || a.startedAt.localeCompare(b.startedAt))) {
    for (const e of s.exercises) {
      const k = subjectKey(sys, e); let sub = map.get(k);
      if (!sub) { sub = { key: k, system: sys, type: e.type, label: '', skill: e.skill, drill: e.name, sessions: 0, last: s.date, points: [], best: null, latest: null, noNumbers: 0 }; map.set(k, sub); }
      sub.label = e.skill ? `${e.skill} · ${e.name}` : e.name; sub.sessions++; sub.last = s.date;      // label = the newest name
      const doneSets = e.sets.filter(x => x.done), nums = doneSets.filter(x => x.actual !== null).map(x => x.actual as number);
      if (doneSets.length && !nums.length) sub.noNumbers++;
      if (nums.length) sub.points.push({ date: s.date, best: Math.max(...nums), sets: e.sets.map(x => (x.done ? x.actual : null)), done: doneSets.length, total: e.sets.length, sessionId: s.id, stage: e.stage, notes: e.notes });
    }
  }
  const out = [...map.values()].filter(x => x.type !== undefined);
  for (const sub of out) { if (sub.points.length) { sub.best = Math.max(...sub.points.map(p => p.best)); sub.latest = sub.points[sub.points.length - 1].best; } }
  return out.sort((a, b) => b.last.localeCompare(a.last) || a.label.localeCompare(b.label));
}
export const change = (sub: Subject) => (sub.points.length >= 2 ? { from: sub.points[sub.points.length - 2].best, to: sub.points[sub.points.length - 1].best } : null);

// ---------- units: stored metric (kg, cm); converted only for display ----------
export type Units = 'metric' | 'imperial';
export type BodyKind = 'weight' | 'chest' | 'waist' | 'arms' | 'thighs' | 'height' | 'custom';
export const KG_PER_LB = 0.45359237, CM_PER_IN = 2.54;
export const unitLabel = (k: BodyKind, u: Units) => (k === 'weight' ? (u === 'metric' ? 'kg' : 'lb') : u === 'metric' ? 'cm' : 'in');
export const toDisplay = (k: BodyKind, metric: number, u: Units) => { const v = u === 'metric' ? metric : k === 'weight' ? metric / KG_PER_LB : metric / CM_PER_IN; return Math.round(v * 10) / 10; };
export const toMetric = (k: BodyKind, shown: number, u: Units) => Math.round((u === 'metric' ? shown : k === 'weight' ? shown * KG_PER_LB : shown * CM_PER_IN) * 100) / 100;

// ---------- milestone suggestions: from real data only; the user decides ----------
export type Suggestion = { id: string; title: string; date: string; skill: string | null; why: string };
export function suggestMilestones(a: { stageAchievements: { skill: string; stage: string; date: string }[]; records: { subject: string; value: number; unit: string; date: string; system: Sys }[]; existingTitles: string[]; dismissed: string[]; today: string }): Suggestion[] {
  const have = new Set(a.existingTitles.map(t => t.trim().toLowerCase())), skip = new Set(a.dismissed), out: Suggestion[] = [];
  for (const s of a.stageAchievements) { const title = `${s.skill}: reached ${s.stage}`; out.push({ id: 'stage|' + title + '|' + s.date, title, date: s.date, skill: s.skill, why: 'You marked this stage as achieved.' }); }
  for (const r of a.records.filter(x => diffDays(x.date, a.today) <= 30)) { const title = `New best: ${r.subject} ${r.value}${r.unit}`; out.push({ id: 'pr|' + title + '|' + r.date, title, date: r.date, skill: null, why: 'A personal record you set in the last 30 days.' }); }
  return out.filter(x => !have.has(x.title.trim().toLowerCase()) && !skip.has(x.id));
}

// ---------- History list: finished sessions + skipped planned sessions (a skipped day has no workout session, only its dated row) ----------
export type HStatus = 'completed' | 'partial' | 'cancelled' | 'skipped';
export type HItem = { key: string; kind: 'session' | 'skipped'; system: Sys; name: string; date: string; status: HStatus; rescheduledFrom: string | null; session?: SessionRow };
export function buildItems(sessions: SessionRow[], dated: DatedRow[]): HItem[] {
  const items: HItem[] = sessions.map(s => ({ key: 's:' + s.id, kind: 'session' as const, system: s.system, name: s.name, date: s.date, status: s.status, rescheduledFrom: s.rescheduledFrom, session: s }));
  const done = new Set(sessions.filter(s => s.scheduledDate).map(s => s.system + s.scheduledDate));
  for (const r of dated) if (r.status === 'skipped' && !done.has(r.system + r.date)) items.push({ key: `k:${r.system}:${r.date}`, kind: 'skipped', system: r.system, name: r.name, date: r.date, status: 'skipped', rescheduledFrom: r.rescheduledFrom });
  return items.sort((a, b) => b.date.localeCompare(a.date) || (b.session?.startedAt ?? '').localeCompare(a.session?.startedAt ?? ''));
}
export type Filters = { from: string; to: string; system: 'all' | Sys; skill: string; exercise: string; status: 'all' | HStatus | 'rescheduled' };
export const NO_FILTERS: Filters = { from: '', to: '', system: 'all', skill: '', exercise: '', status: 'all' };
export const activeFilters = (f: Filters) => (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter(k => f[k] !== NO_FILTERS[k]).length;
export function applyFilters(items: HItem[], f: Filters): HItem[] {
  const ex = f.exercise.trim().toLowerCase();
  return items.filter(i => {
    if (f.from && i.date < f.from) return false; if (f.to && i.date > f.to) return false;
    if (f.system !== 'all' && i.system !== f.system) return false;
    if (f.status === 'rescheduled' ? !i.rescheduledFrom : f.status !== 'all' && i.status !== f.status) return false;
    if (f.skill || ex) {                                   // these look inside the saved exercises, so a skipped day (nothing recorded) cannot match
      if (!i.session) return false;
      if (f.skill && !i.session.exercises.some(e => (e.skill ?? '') === f.skill)) return false;
      if (ex && !i.session.exercises.some(e => e.name.toLowerCase().includes(ex) || (e.skill ?? '').toLowerCase().includes(ex))) return false;
    }
    return true;
  });
}
export const monthGrid = (monthStart: string) => { const m0 = mondayOf(monthStart); return Array.from({ length: 42 }, (_, i) => plusDays(m0, i)); };
export const addMonths = (monthStart: string, n: number) => { const d = parse(monthStart); return iso(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
