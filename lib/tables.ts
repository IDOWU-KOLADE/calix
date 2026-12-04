// CALIX Phase 7: records, milestones, journal, body measurements and units. Plain Supabase calls on tables that already exist (RLS + grants since 001).
// Reads fall back to a device copy when offline. Writes need a connection and say so (no silent queueing, so nothing is half-saved).
import type { SupabaseClient } from '@supabase/supabase-js';
import { MType, isNetworkError } from './workouts';
import type { BodyKind, Sys, Units } from './stats';

export async function cached<T>(uid: string, name: string, run: () => Promise<T>): Promise<{ data: T; offline: boolean }> {
  const k = `calix:${name}:${uid}`;
  try { const data = await run(); try { localStorage.setItem(k, JSON.stringify(data)); } catch {} return { data, offline: false }; }
  catch (e) { if (isNetworkError(e)) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); if (v) return { data: v as T, offline: true }; } catch {} } throw e; }
}
export const clearTableCaches = (uid: string) => { for (const n of ['records', 'milestones', 'journal', 'body']) { try { localStorage.removeItem(`calix:${n}:${uid}`); } catch {} } };
export const writeError = (e: any, what: string) => isNetworkError(e) ? `You’re offline. ${what} needs a connection.` : e?.message || `Could not ${what.toLowerCase()}.`;
const must = (r: { error: any }) => { if (r.error) throw r.error; };

// ---- personal records ----
export type RecordRow = { id: string; system: Sys; subject: string; type: MType; value: number; date: string; manual: boolean; note: string; sourceSetId: string | null };
export const fetchRecords = async (db: SupabaseClient): Promise<RecordRow[]> => {
  const r = await db.from('personal_records').select('id,system,subject_name,measurement_type,value,achieved_on,is_manual,note,source_set_id').order('achieved_on', { ascending: false }).limit(1000); must(r);
  return (r.data as any[]).map(x => ({ id: x.id, system: x.system, subject: x.subject_name, type: x.measurement_type, value: Number(x.value), date: x.achieved_on, manual: x.is_manual, note: x.note ?? '', sourceSetId: x.source_set_id }));
};
// Correcting an automatic record turns it into a manual one (kept by any later recompute). Adding a record by hand is always manual.
export const saveRecord = async (db: SupabaseClient, r: Pick<RecordRow, 'system' | 'subject' | 'type' | 'value' | 'date' | 'note'> & { id?: string }) => {
  const row = { system: r.system, subject_name: r.subject.trim(), measurement_type: r.type, value: r.value, achieved_on: r.date, note: r.note.trim() || null, is_manual: true };
  must(r.id ? await db.from('personal_records').update(row).eq('id', r.id) : await db.from('personal_records').insert(row));
};
export const deleteManualRecord = async (db: SupabaseClient, id: string) => must(await db.from('personal_records').delete().eq('id', id).eq('is_manual', true));

// ---- milestones ----
export type Milestone = { id: string; title: string; date: string; skillId: string | null; note: string; source: 'manual' | 'suggested_accepted' };
export const fetchMilestones = async (db: SupabaseClient): Promise<Milestone[]> => {
  const r = await db.from('milestones').select('id,title,achieved_on,skill_id,note,source').order('achieved_on', { ascending: false }).limit(500); must(r);
  return (r.data as any[]).map(x => ({ id: x.id, title: x.title, date: x.achieved_on, skillId: x.skill_id, note: x.note ?? '', source: x.source }));
};
export const saveMilestone = async (db: SupabaseClient, m: Omit<Milestone, 'id'> & { id?: string }) => {
  const row = { title: m.title.trim(), achieved_on: m.date, skill_id: m.skillId, note: m.note.trim() || null, source: m.source };
  must(m.id ? await db.from('milestones').update(row).eq('id', m.id) : await db.from('milestones').insert(row));
};
export const deleteMilestone = async (db: SupabaseClient, id: string) => must(await db.from('milestones').delete().eq('id', id));
const dkey = (u: string) => `calix:ms-dismissed:${u}`;
export const readDismissed = (u: string): string[] => { try { const v = JSON.parse(localStorage.getItem(dkey(u)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
export const dismissSuggestion = (u: string, id: string) => { try { localStorage.setItem(dkey(u), JSON.stringify([...new Set([...readDismissed(u), id])].slice(-200))); } catch {} };

// ---- journal ----
export type JournalCat = 'physique' | 'skill' | 'general';
export type Entry = { id: string; title: string; date: string; body: string; category: JournalCat | null; exercise: string; skillId: string | null; tags: string[] };
export const fetchJournal = async (db: SupabaseClient): Promise<Entry[]> => {
  const r = await db.from('journal_entries').select('id,title,entry_date,body,category,linked_exercise,linked_skill_id,tags').order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000); must(r);
  return (r.data as any[]).map(x => ({ id: x.id, title: x.title, date: x.entry_date, body: x.body ?? '', category: x.category, exercise: x.linked_exercise ?? '', skillId: x.linked_skill_id, tags: x.tags ?? [] }));
};
export const parseTags = (s: string) => [...new Set(s.split(/[,#\n]/).map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
export const saveEntry = async (db: SupabaseClient, e: Omit<Entry, 'id'> & { id?: string }) => {
  const row = { title: e.title.trim(), entry_date: e.date, body: e.body, category: e.category, linked_exercise: e.exercise.trim() || null, linked_skill_id: e.skillId, tags: e.tags };
  must(e.id ? await db.from('journal_entries').update(row).eq('id', e.id) : await db.from('journal_entries').insert(row));
};
export const deleteEntry = async (db: SupabaseClient, id: string) => must(await db.from('journal_entries').delete().eq('id', id));
export const searchEntries = (list: Entry[], q: string, cat: JournalCat | 'all') => {
  const n = q.trim().toLowerCase();
  return list.filter(e => (cat === 'all' || e.category === cat) && (!n || [e.title, e.body, e.exercise, ...e.tags].some(t => t.toLowerCase().includes(n))));
};

// ---- body measurements (stored metric: kg, cm) ----
export type Measure = { id: string; date: string; kind: BodyKind; label: string; value: number; note: string };
export const fetchMeasures = async (db: SupabaseClient): Promise<Measure[]> => {
  const r = await db.from('body_measurements').select('id,measured_on,kind,custom_label,value,note').order('measured_on', { ascending: false }).limit(2000); must(r);
  return (r.data as any[]).map(x => ({ id: x.id, date: x.measured_on, kind: x.kind, label: x.custom_label ?? '', value: Number(x.value), note: x.note ?? '' }));
};
export const saveMeasure = async (db: SupabaseClient, m: Omit<Measure, 'id'> & { id?: string }) => {
  const row = { measured_on: m.date, kind: m.kind, custom_label: m.kind === 'custom' ? m.label.trim() : null, value: m.value, note: m.note.trim() || null };
  must(m.id ? await db.from('body_measurements').update(row).eq('id', m.id) : await db.from('body_measurements').insert(row));
};
export const deleteMeasure = async (db: SupabaseClient, id: string) => must(await db.from('body_measurements').delete().eq('id', id));

// ---- units (profiles.unit_system, existing column) ----
export const readUnits = (): Units => { try { return localStorage.getItem('calix:units') === 'imperial' ? 'imperial' : 'metric'; } catch { return 'metric'; } };
export const writeUnits = (u: Units) => { try { localStorage.setItem('calix:units', u); } catch {} };
export const fetchUnits = async (db: SupabaseClient, uid: string): Promise<Units | undefined> => { const r = await db.from('profiles').select('unit_system').eq('id', uid).maybeSingle(); if (r.error || !r.data) return undefined; return (r.data as any).unit_system === 'imperial' ? 'imperial' : 'metric'; };
export const saveUnits = async (db: SupabaseClient, uid: string, u: Units) => must(await db.from('profiles').update({ unit_system: u }).eq('id', uid));
