// "Export my data": every table that holds the user's own data, as one ZIP with a JSON file, one CSV per table and a readable training log.
// Reads only through the signed-in session (Row Level Security), so it can only ever contain the caller's own rows.
// Not included on purpose: push_subscriptions (device keys, not training data), active_sessions (a temporary resume copy), notification_log and schedule_state (internal bookkeeping).
import type { SupabaseClient } from '@supabase/supabase-js';
import { makeZip, utf8 } from './zip';

export const EXPORT_TABLES: { name: string; id: boolean }[] = [
  { name: 'profiles', id: false }, { name: 'weekly_plan', id: false }, { name: 'workouts', id: true }, { name: 'workout_exercises', id: true }, { name: 'exercise_set_targets', id: true },
  { name: 'skills', id: true }, { name: 'skill_stages', id: true }, { name: 'skill_drills', id: true }, { name: 'skill_session_templates', id: true }, { name: 'skill_template_drills', id: true },
  { name: 'skill_weekly_plan', id: false }, { name: 'scheduled_sessions', id: true }, { name: 'schedule_overrides', id: false },
  { name: 'workout_sessions', id: true }, { name: 'session_exercises', id: true }, { name: 'session_sets', id: true }, { name: 'session_corrections', id: true },
  { name: 'personal_records', id: true }, { name: 'milestones', id: true }, { name: 'journal_entries', id: true }, { name: 'body_measurements', id: true }, { name: 'notification_settings', id: false },
];
type Row = Record<string, any>;
const cell = (v: any) => { if (v === null || v === undefined) return ''; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function toCsv(rows: Row[], cols?: string[]): string {
  const keys = cols ?? [...new Set(rows.flatMap(r => Object.keys(r)))];
  return '\uFEFF' + [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n';      // BOM so Excel reads UTF-8
}
// One row per set: the log most people want to open in a spreadsheet.
export function trainingLog(t: Record<string, Row[]>): Row[] {
  const sess = new Map((t.workout_sessions ?? []).map(s => [s.id, s])), ex = new Map((t.session_exercises ?? []).map(e => [e.id, e]));
  const rows: Row[] = [];
  for (const st of t.session_sets ?? []) {
    const e = ex.get(st.session_exercise_id), s = e ? sess.get(e.session_id) : undefined; if (!e || !s) continue;
    rows.push({ date: String(s.started_at).slice(0, 10), started_at: s.started_at, system: s.system, session: s.name, session_status: s.status, duration_seconds: s.active_seconds,
      skill: e.skill_name ?? '', stage: e.stage_name ?? '', exercise: e.name, measurement: e.measurement_type, exercise_status: e.status, set: st.set_number,
      target: st.target, actual: st.actual, set_completed: st.completed, edited: st.edited });
  }
  return rows.sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)) || String(a.exercise).localeCompare(String(b.exercise)) || a.set - b.set);
}
export async function readAll(db: SupabaseClient, name: string, hasId: boolean): Promise<Row[]> {
  const out: Row[] = [], size = 1000;
  for (let from = 0; ; from += size) {
    let q = db.from(name).select('*'); if (hasId) q = q.order('id');
    const { data, error } = await q.range(from, from + size - 1); if (error) throw error;
    out.push(...(data as Row[])); if (!hasId || (data as Row[]).length < size) break;
  }
  return out;
}
export type ExportResult = { zip: Uint8Array; counts: Record<string, number>; failed: string[] };
export async function exportAllData(db: SupabaseClient, email: string, onProgress?: (done: number, total: number) => void): Promise<ExportResult> {
  const tables: Record<string, Row[]> = {}, failed: string[] = [], counts: Record<string, number> = {};
  let n = 0;
  for (const t of EXPORT_TABLES) {
    try { tables[t.name] = await readAll(db, t.name, t.id); counts[t.name] = tables[t.name].length; } catch { failed.push(t.name); }
    onProgress?.(++n, EXPORT_TABLES.length);
  }
  const at = new Date().toISOString();
  const readme = ['CALIX data export', `Account: ${email}`, `Exported: ${at}`, '',
    'calix-export.json : every table below, as saved in your account (dates and times as stored; weights in kg, lengths in cm).',
    'training-log.csv  : one row per set you performed (open in Excel / Sheets).', 'csv/<table>.csv  : each table on its own.', '',
    'Left out on purpose: device notification keys, the temporary "resume workout" copy and internal bookkeeping.',
    failed.length ? `WARNING: these tables could not be read and are NOT in this export: ${failed.join(', ')}. Try again when you are online.` : 'All tables were read.', '',
    ...Object.entries(counts).map(([k, v]) => `${k}: ${v} rows`)].join('\r\n');
  const files = [{ name: 'README.txt', data: utf8(readme) }, { name: 'calix-export.json', data: utf8(JSON.stringify({ exported_at: at, account: email, tables }, null, 1)) },
    { name: 'training-log.csv', data: utf8(toCsv(trainingLog(tables), ['date', 'started_at', 'system', 'session', 'session_status', 'duration_seconds', 'skill', 'stage', 'exercise', 'measurement', 'exercise_status', 'set', 'target', 'actual', 'set_completed', 'edited'])) },
    ...Object.entries(tables).map(([k, rows]) => ({ name: `csv/${k}.csv`, data: utf8(toCsv(rows)) }))];
  return { zip: makeZip(files), counts, failed };
}
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
