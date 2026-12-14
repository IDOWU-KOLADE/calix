// Types and device-side helpers for the weekly physique structure. Index 0 = Monday.
export type DayPlan = { kind: 'workout'; name: string; blocks?: string[] } | { kind: 'rest' };     // name = the blocks joined with " + "; blocks = their ids (older saved routines have none)
export type WeeklyRoutine = DayPlan[];
export type Theme = 'dark' | 'light' | 'system';
export const DAY_NAMES = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const todayIndex = (d = new Date()) => (d.getDay() + 6) % 7;

const valid = (r: unknown): r is WeeklyRoutine => Array.isArray(r) && r.length === 7;
const read = (k: string) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v; } catch { return null; } };

// Phase 1 stored an unowned routine here. It is only ever imported with the user's explicit consent.
export const readLegacy = (): WeeklyRoutine | null => { const r = read('calix:routine:v1'); return valid(r) ? r : null; };
export const clearLegacy = () => localStorage.removeItem('calix:routine:v1');

// Per-account device cache so the app opens offline. `pending` = changes not yet confirmed by the cloud.
export type Cache = { routine: WeeklyRoutine; pending: boolean };
const ck = (uid: string) => `calix:cache:${uid}`;
export const readCache = (uid: string): Cache | null => { const c = read(ck(uid)); return c && valid(c.routine) ? c : null; };
export const writeCache = (uid: string, c: Cache) => localStorage.setItem(ck(uid), JSON.stringify(c));
export const clearCache = (uid: string) => localStorage.removeItem(ck(uid));

export function applyTheme(t: Theme) {
  const v = t === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t;
  document.documentElement.dataset.theme = v;
  try { localStorage.setItem('calix:theme', t); } catch {}
}
