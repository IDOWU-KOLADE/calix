// CALIX Phase 7 data layer: finished sessions + dated sessions for History and Progress. Read-only except correctSession().
// Real rows only. The newest sessions are cached on the device so History opens offline; editing needs a connection.
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { isNetworkError } from './workouts';
import { DatedRow, ExRow, SessionRow, localDate, iso, plusDays } from './stats';

export type TrainingData = { sessions: SessionRow[]; dated: DatedRow[]; capped: boolean; at: number };
const SESSION_LIMIT = 400, CACHE_SESSIONS = 120;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const SEL = (sec: boolean) => 'id,system,name,status,started_at,ended_at,active_seconds,notes,scheduled_session_id,' +
  `session_exercises(id,position,name,${sec ? 'section,' : ''}measurement_type,status,notes,skill_name,stage_name,skill_ref,drill_ref,rest_seconds,session_sets(id,set_number,target,actual,completed,edited,rest_seconds))`;

export async function fetchTraining(db: SupabaseClient, today: string): Promise<TrainingData> {
  const since = plusDays(today, -400);
  const [ws, sc] = await Promise.all([
    (async () => { const q = () => db.from('workout_sessions'); let r = await q().select(SEL(true)).order('started_at', { ascending: false }).limit(SESSION_LIMIT);
      if (r.error) r = await q().select(SEL(false)).order('started_at', { ascending: false }).limit(SESSION_LIMIT) as any;       // migration 010 (sections) not run yet
      return r; })(),
    db.from('scheduled_sessions').select('id,system,session_date,status,rescheduled_from,name').gte('session_date', since).order('session_date', { ascending: false }).limit(3000)]);
  if (ws.error) throw ws.error; if (sc.error) throw sc.error;
  const sched = new Map<string, { date: string; from: string | null }>();
  const dated: DatedRow[] = (sc.data as any[]).map(r => { sched.set(r.id, { date: r.session_date, from: r.rescheduled_from }); return { system: r.system, date: r.session_date, status: r.status, rescheduledFrom: r.rescheduled_from, name: r.system === 'physique' ? String(r.name).toUpperCase() : r.name }; });
  const sessions: SessionRow[] = (ws.data as any[]).map(r => {
    const s = r.scheduled_session_id ? sched.get(r.scheduled_session_id) : undefined;
    const exercises: ExRow[] = [...(r.session_exercises ?? [])].sort((a: any, b: any) => a.position - b.position).map((e: any) => ({
      id: e.id, section: e.section ?? null, name: e.name, type: e.measurement_type, status: e.status, position: e.position, notes: e.notes ?? '', skill: e.skill_name ?? null, stage: e.stage_name ?? null,
      skillRef: e.skill_ref ?? null, drillRef: e.drill_ref ?? null, rest: e.rest_seconds ?? null,
      sets: [...(e.session_sets ?? [])].sort((a: any, b: any) => a.set_number - b.set_number).map((x: any) => ({ id: x.id, n: x.set_number, target: num(x.target), actual: num(x.actual), done: !!x.completed, edited: !!x.edited, rest: x.rest_seconds ?? null })) }));
    return { id: r.id, system: r.system, name: r.system === 'physique' ? String(r.name).toUpperCase() : r.name, status: r.status, startedAt: r.started_at, endedAt: r.ended_at, activeSeconds: r.active_seconds, notes: r.notes ?? '',
      date: s?.date ?? localDate(r.started_at), scheduledDate: s?.date ?? null, rescheduledFrom: s?.from ?? null, exercises };
  });
  return { sessions, dated, capped: sessions.length >= SESSION_LIMIT, at: Date.now() };
}

// ---- device cache (best effort; never blocks) ----
const ck = (u: string) => `calix:train:${u}`;
export const readTrainCache = (u: string): TrainingData | null => { try { const v = JSON.parse(localStorage.getItem(ck(u)) || 'null'); return v && Array.isArray(v.sessions) && Array.isArray(v.dated) ? v : null; } catch { return null; } };
const writeTrainCache = (u: string, d: TrainingData) => { try { localStorage.setItem(ck(u), JSON.stringify({ ...d, sessions: d.sessions.slice(0, CACHE_SESSIONS), capped: d.capped || d.sessions.length > CACHE_SESSIONS })); } catch { /* storage full: skip the local copy */ } };
export const clearTrainCache = (u: string) => { try { localStorage.removeItem(ck(u)); } catch {} };

// ---- shared in-memory store so History and Progress load once ----
type Status = 'loading' | 'ready' | 'offline' | 'error';
let mem: { uid: string; data: TrainingData } | null = null; const subs = new Set<() => void>(); const bump = () => subs.forEach(f => f());
export function useTraining(uid: string) {
  const [, force] = useState(0); const [status, setStatus] = useState<Status>(mem?.uid === uid ? 'ready' : 'loading'); const [error, setError] = useState('');
  useEffect(() => { const f = () => force(n => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const load = useCallback(async () => {
    if (!supabase || !uid) return; setError('');
    if (mem?.uid !== uid) { const c = readTrainCache(uid); if (c) { mem = { uid, data: c }; bump(); } }
    try { const d = await fetchTraining(supabase, iso(new Date())); mem = { uid, data: d }; writeTrainCache(uid, d); setStatus('ready'); bump(); }
    catch (e: any) { if (mem?.uid === uid && isNetworkError(e)) setStatus('offline'); else if (mem?.uid === uid) { setStatus('offline'); } else { setError(e?.message || 'Could not load your training.'); setStatus('error'); } }
  }, [uid]);
  useEffect(() => { if (uid) void load(); }, [uid, load]);
  useEffect(() => { const h = () => { void load(); }; window.addEventListener('online', h); return () => window.removeEventListener('online', h); }, [load]);
  const data = mem?.uid === uid ? mem.data : null;
  return { data, status: data && status === 'loading' ? 'ready' as Status : status, error, reload: load };
}

// ---- limited editing ----
export type SetEdit = { set_id: string; actual?: number | null; completed?: boolean };
export type CorrectionInput = { session_id: string; notes?: string; exercises: { exercise_id: string; notes?: string; sets: SetEdit[] }[] };
export async function correctSession(db: SupabaseClient, p: CorrectionInput): Promise<{ changes: number; records_rewritten: number }> {
  const { data, error } = await db.rpc('correct_session', { p }); if (error) throw error; return data as any;
}
export type Correction = { id: string; exercise: string | null; set: number | null; field: string; old: string | null; neu: string | null; at: string };
export async function fetchCorrections(db: SupabaseClient, sessionId: string): Promise<Correction[]> {
  const { data, error } = await db.from('session_corrections').select('id,exercise_name,set_number,field,old_value,new_value,corrected_at').eq('session_id', sessionId).order('corrected_at');
  if (error) throw error; return (data as any[]).map(r => ({ id: r.id, exercise: r.exercise_name, set: r.set_number, field: r.field, old: r.old_value, neu: r.new_value, at: r.corrected_at }));
}
export const friendlyError = (e: any, what: string) => isNetworkError(e) ? `You’re offline. ${what} needs a connection.` : /correct_session|session_corrections|schema cache|does not exist|Could not find/i.test(e?.message || '') ? 'This feature needs migration 008 (see README). Run it in Supabase, then try again.' : e?.message || `Could not ${what.toLowerCase()}.`;
