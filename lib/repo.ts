import type { SupabaseClient } from '@supabase/supabase-js';
import { WeeklyRoutine, Theme } from './routine';

export async function fetchRoutine(db: SupabaseClient): Promise<WeeklyRoutine | null> {
  const { data, error } = await db.from('weekly_plan').select('weekday, workouts(name)').order('weekday');
  if (error) throw error;
  if (!data || data.length === 0) return null;                       // no routine yet
  const days: WeeklyRoutine = Array.from({ length: 7 }, () => ({ kind: 'rest' as const }));
  for (const row of data as any[]) {
    const w = Array.isArray(row.workouts) ? row.workouts[0] : row.workouts;
    if (w?.name) days[row.weekday] = { kind: 'workout', name: w.name };
  }
  return days;
}
export async function pushRoutine(db: SupabaseClient, r: WeeklyRoutine): Promise<void> {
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
