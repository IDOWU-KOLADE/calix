import type { SupabaseClient } from '@supabase/supabase-js';
import { WeeklyRoutine, Theme } from './routine';

export async function fetchRoutine(db: SupabaseClient): Promise<WeeklyRoutine | null> {
  const { data, error } = await db.from('weekly_plan').select('weekday, workout_id, workouts(name)').order('weekday');
  if (error) throw error;
  if (!data || data.length === 0) return null;                       // no routine yet
  const days: WeeklyRoutine = Array.from({ length: 7 }, () => ({ kind: 'rest' as const }));
  for (const row of data as any[]) {                                 // the single-workout copy (what older versions saved)
    const w = Array.isArray(row.workouts) ? row.workouts[0] : row.workouts;
    if (w?.name && row.workout_id) days[row.weekday] = { kind: 'workout', name: String(w.name).toUpperCase(), blocks: [row.workout_id] };
  }
  const b = await db.from('weekly_plan_blocks').select('weekday, position, workout_id, workouts(name)').order('weekday').order('position');
  if (!b.error && b.data && b.data.length) {                         // migration 010: the real list of blocks per day (if the table is missing we keep the copy above)
    const by: Record<number, { id: string; name: string }[]> = {};
    for (const row of b.data as any[]) { const w = Array.isArray(row.workouts) ? row.workouts[0] : row.workouts; if (w?.name) (by[row.weekday] ||= []).push({ id: row.workout_id, name: String(w.name).toUpperCase() }); }
    for (const [wd, list] of Object.entries(by)) days[Number(wd)] = { kind: 'workout', name: list.map(x => x.name).join(' + '), blocks: list.map(x => x.id) };
  }
  return days;
}
const missingFn = (e: any) => e?.code === 'PGRST202' || e?.code === '42883' || /could not find the function|does not exist/i.test(e?.message || '');
// Saves the weekly structure. New style: block ids only (never creates a workout). today/locked let the server refresh today's UNSTARTED session
// (never a finished or running one). If migration 010 is not run yet, a plain one-block-per-day week still saves the old way; combined days ask for the migration.
export async function pushRoutine(db: SupabaseClient, r: WeeklyRoutine, o: { today: string; locked: string[] } = { today: new Date().toISOString().slice(0, 10), locked: [] }): Promise<void> {
  const legacyNames = r.some(d => d.kind === 'workout' && !d.blocks?.length);
  if (!legacyNames) {
    const { error } = await db.rpc('save_weekly_structure', { p_days: r.map(d => (d.kind === 'workout' ? d.blocks ?? [] : [])), p_today: o.today, p_locked: o.locked });
    if (!error) return;
    if (!missingFn(error)) throw error;
    if (r.some(d => d.kind === 'workout' && (d.blocks?.length ?? 0) > 1)) throw new Error('Combining workout blocks needs database migration 010. Run it in Supabase first.');
  }
  const { error } = await db.rpc('save_weekly_routine', { p_days: r.map(d => (d.kind === 'workout' ? d.name : null)) });
  if (error) throw error;
}
export async function fetchProfile(db: SupabaseClient, uid: string): Promise<{ theme: Theme; rest_between_sets: number; rest_between_exercises: number } | null> {
  const got = await db.from('profiles').select('theme,rest_between_sets,rest_between_exercises').eq('id', uid).maybeSingle();
  if (got.error) throw got.error;
  if (got.data) return got.data as any;
  const ins = await db.from('profiles').upsert({ id: uid }, { onConflict: 'id', ignoreDuplicates: true });   // self-heal if the signup trigger was missed
  if (ins.error) throw ins.error;
  return { theme: 'dark', rest_between_sets: 90, rest_between_exercises: 120 };
}
export async function saveTheme(db: SupabaseClient, uid: string, theme: Theme) {
  const { error } = await db.from('profiles').update({ theme }).eq('id', uid);
  if (error) throw error;
}

// Audio settings live inside the existing profiles.sound_prefs jsonb under the key "audio" (no migration needed; legacy keys are kept).
// fetchAudio: undefined = could not read (leave the device copy alone), null = nothing saved in the account yet.
export async function fetchAudio(db: SupabaseClient, uid: string): Promise<unknown | null | undefined> {
  const r = await db.from('profiles').select('sound_prefs').eq('id', uid).maybeSingle();
  if (r.error || !r.data) return undefined;
  const a = (r.data as any).sound_prefs?.audio; return a && typeof a === 'object' ? a : null;
}
export async function saveAudio(db: SupabaseClient, uid: string, audio: unknown) {
  const cur = await db.from('profiles').select('sound_prefs').eq('id', uid).maybeSingle();
  if (cur.error) throw cur.error;
  const base = (cur.data as any)?.sound_prefs; const merged = { ...(base && typeof base === 'object' ? base : {}), audio };
  const { error } = await db.from('profiles').update({ sound_prefs: merged }).eq('id', uid);
  if (error) throw error;
}

// Phase 8: display name, timezone and workout (rest) defaults. Each call tolerates failure: the app keeps working with what the device has.
export async function fetchExtras(db: SupabaseClient, uid: string): Promise<{ displayName: string; timezone: string } | undefined> {
  const r = await db.from('profiles').select('display_name,timezone').eq('id', uid).maybeSingle();
  if (r.error || !r.data) return undefined;
  return { displayName: ((r.data as any).display_name ?? '') as string, timezone: ((r.data as any).timezone ?? 'UTC') as string };
}
export async function saveDisplayName(db: SupabaseClient, uid: string, name: string) {
  const { error } = await db.from('profiles').update({ display_name: name.trim() ? name.trim().slice(0, 40) : null }).eq('id', uid);
  if (error) throw error;
}
export async function saveTimezone(db: SupabaseClient, uid: string, tz: string) {
  const { error } = await db.from('profiles').update({ timezone: tz }).eq('id', uid);
  if (error) throw error;
}
export const clampRest = (n: number) => Math.min(3600, Math.max(5, Math.round(n)));
export async function saveRestDefaults(db: SupabaseClient, uid: string, sets: number, exercise: number) {
  const { error } = await db.from('profiles').update({ rest_between_sets: clampRest(sets), rest_between_exercises: clampRest(exercise) }).eq('id', uid);
  if (error) throw error;
}
