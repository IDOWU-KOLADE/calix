import { unitOf } from '@/lib/workouts';
import type { MType } from '@/lib/workouts';
import type { SessionRow } from '@/lib/stats';
export const fmtVal = (t: MType, v: number) => { const u = unitOf(t); return `${Math.round(v * 100) / 100}${u ? (u.length <= 2 ? u : ' ' + u) : ''}`; };
export const fmtDur = (sec: number | null) => { if (sec === null || sec === undefined) return '—'; const m = Math.round(sec / 60); return m < 1 ? `${sec}s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
export const STATUS: Record<string, { text: string; cls: string }> = { completed: { text: 'Completed', cls: 'ok' }, partial: { text: 'Partly done', cls: 'partial' }, cancelled: { text: 'Cancelled', cls: 'cancel' }, skipped: { text: 'Skipped', cls: 'skip' } };
export const sessionTotals = (s: SessionRow) => ({ ex: s.exercises.length, exDone: s.exercises.filter(e => e.status === 'completed').length, sets: s.exercises.reduce((n, e) => n + e.sets.length, 0), setsDone: s.exercises.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0), edited: s.exercises.some(e => e.sets.some(x => x.edited)) });
export const FIELD_LABEL: Record<string, string> = { actual: 'value', completed: 'done', exercise_notes: 'exercise notes', session_notes: 'session notes', set_note: 'set note' };
