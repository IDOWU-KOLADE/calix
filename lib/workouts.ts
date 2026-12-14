import type { SupabaseClient } from '@supabase/supabase-js';
export type MType = 'reps' | 'hold_time' | 'attempts' | 'successful_attempts' | 'distance' | 'custom';
export type Exercise = { id: string; name: string; type: MType; sets: number[]; rest: number | null; notes: string; section?: string };   // section = the workout block it came from (only set inside a combined session)
export type Workout = { id: string; name: string; notes: string; exercises: Exercise[] };
export const MTYPES: { value: MType; label: string; unit: string }[] = [
  { value: 'reps', label: 'Reps', unit: 'reps' }, { value: 'hold_time', label: 'Hold time', unit: 's' },
  { value: 'attempts', label: 'Attempts', unit: 'attempts' }, { value: 'successful_attempts', label: 'Successful attempts', unit: 'successes' },
  { value: 'distance', label: 'Distance', unit: 'm' }, { value: 'custom', label: 'Custom', unit: '' }];
export const unitOf = (t: MType) => MTYPES.find(m => m.value === t)?.unit ?? '';
export const newId = () => crypto.randomUUID();
export const blankExercise = (): Exercise => ({ id: newId(), name: '', type: 'reps', sets: [10, 10, 10], rest: null, notes: '' });
export const totalSets = (w: Workout) => w.exercises.reduce((n, e) => n + e.sets.length, 0);
export const findByName = (ws: Workout[], name: string) => ws.find(w => w.name.toLowerCase() === name.toLowerCase());
export const upperName = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();      // workout names are shown and saved in UPPERCASE (exercise names are not)
export function summary(e: Exercise) {
  const same = e.sets.every(s => s === e.sets[0]); const u = unitOf(e.type);
  return `${e.sets.length} ${e.sets.length === 1 ? 'set' : 'sets'} · ${same ? e.sets[0] : e.sets.join(' / ')}${u ? ' ' + u : ''}`;
}
export const isNetworkError = (e: any) => !e?.code;     // server rejections carry a Postgres/PostgREST code; network failures do not

export async function fetchWorkouts(db: SupabaseClient): Promise<Workout[]> {
  const { data, error } = await db.from('workouts')
    .select('id,name,notes,workout_exercises(id,position,name,measurement_type,rest_seconds,notes,exercise_set_targets(set_number,target))')
    .eq('archived', false).order('name');
  if (error) throw error;
  return (data as any[]).map(w => ({
    id: w.id, name: upperName(w.name), notes: w.notes ?? '',
    exercises: [...w.workout_exercises].sort((a, b) => a.position - b.position).map((e: any) => ({
      id: e.id, name: e.name, type: e.measurement_type, rest: e.rest_seconds, notes: e.notes ?? '',
      sets: [...e.exercise_set_targets].sort((a: any, b: any) => a.set_number - b.set_number).map((s: any) => Number(s.target)) })) }));
}
export async function pushWorkout(db: SupabaseClient, w: Workout): Promise<void> {
  const { error } = await db.rpc('save_workout', { p_id: w.id, p_name: upperName(w.name), p_notes: w.notes,
    p_exercises: w.exercises.map(e => ({ name: e.name, type: e.type, rest: e.rest, notes: e.notes, sets: e.sets })) });
  if (error) throw error;
}
export async function removeWorkout(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from('workouts').delete().eq('id', id);
  if (error) throw error;
}
// Device cache: lets edits survive offline. pending = workouts to push, deleted = ids to delete in the cloud.
export type WkCache = { workouts: Workout[]; pending: string[]; deleted: string[] };
const key = (uid: string) => `calix:wk:${uid}`;
export const readWk = (uid: string): WkCache | null => { try { const c = JSON.parse(localStorage.getItem(key(uid)) || 'null'); return c && Array.isArray(c.workouts) ? c : null; } catch { return null; } };
export const writeWk = (uid: string, c: WkCache) => localStorage.setItem(key(uid), JSON.stringify(c));
export const clearWk = (uid: string) => localStorage.removeItem(key(uid));
