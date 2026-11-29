// CALIX skills (Phase 5): types, Supabase calls and device cache. Skill data is completely separate from physique workouts.
import type { SupabaseClient } from '@supabase/supabase-js';
import { Exercise, MType, newId } from './workouts';
import type { SkillRef } from './session';

export type Stage = { id: string; name: string; achievedOn: string | null; notes: string };
export type Drill = { id: string; name: string; type: MType; sets: number; target: number; rest: number | null; notes: string };
export type Skill = { id: string; name: string; notes: string; archived: boolean; currentStageId: string | null; stages: Stage[]; drills: Drill[] };
export type Template = { id: string; name: string; drillIds: string[] };            // ordered; drills may belong to different skills
export type SkillData = { skills: Skill[]; templates: Template[]; plan: (string | null)[] };   // plan[0] = Monday ... plan[6] = Sunday
export const emptySkillData = (): SkillData => ({ skills: [], templates: [], plan: Array(7).fill(null) });

export const blankSkill = (): Skill => ({ id: newId(), name: '', notes: '', archived: false, currentStageId: null, stages: [], drills: [] });
export const blankStage = (): Stage => ({ id: newId(), name: '', achievedOn: null, notes: '' });
export const blankDrill = (): Drill => ({ id: newId(), name: '', type: 'hold_time', sets: 3, target: 20, rest: null, notes: '' });
export const currentStage = (s: Skill) => s.stages.find(x => x.id === s.currentStageId) ?? null;
export const findDrill = (d: SkillData, id: string) => { for (const s of d.skills) { const x = s.drills.find(y => y.id === id); if (x) return { skill: s, drill: x }; } return null; };

// A drill becomes an exercise for the workout engine. The skill/stage are copied now (a snapshot), so the saved session never changes later.
export function drillExercise(skill: Skill, drill: Drill): Exercise & { skill: SkillRef } {
  return { id: newId(), name: drill.name, type: drill.type, sets: Array.from({ length: drill.sets }, () => drill.target), rest: drill.rest, notes: drill.notes,
    skill: { skillId: skill.id, skillName: skill.name, stageName: currentStage(skill)?.name ?? '', drillId: drill.id } };
}
export function templateExercises(d: SkillData, t: Template) {
  return t.drillIds.map(id => findDrill(d, id)).filter((x): x is NonNullable<typeof x> => !!x).map(x => drillExercise(x.skill, x.drill));
}

export async function fetchSkillData(db: SupabaseClient): Promise<SkillData> {
  // Separate queries (not embedded): skills and stages point at each other (current stage), which makes embedding ambiguous.
  const [s, g, d, t, td, p] = await Promise.all([
    db.from('skills').select('id,name,notes,archived,current_stage_id').order('created_at'),
    db.from('skill_stages').select('id,skill_id,position,name,achieved_on,notes').order('position'),
    db.from('skill_drills').select('id,skill_id,position,name,measurement_type,sets,target,rest_seconds,notes').order('position'),
    db.from('skill_session_templates').select('id,name').order('created_at'),
    db.from('skill_template_drills').select('template_id,drill_id,position').order('position'),
    db.from('skill_weekly_plan').select('weekday,template_id')]);
  for (const r of [s, g, d, t, td, p]) if (r.error) throw r.error;
  const plan: (string | null)[] = Array(7).fill(null); for (const r of p.data as any[]) plan[r.weekday] = r.template_id;
  return {
    plan,
    skills: (s.data as any[]).map(x => ({ id: x.id, name: x.name, notes: x.notes ?? '', archived: x.archived, currentStageId: x.current_stage_id,
      stages: (g.data as any[]).filter(y => y.skill_id === x.id).map(y => ({ id: y.id, name: y.name, achievedOn: y.achieved_on, notes: y.notes ?? '' })),
      drills: (d.data as any[]).filter(y => y.skill_id === x.id).map(y => ({ id: y.id, name: y.name, type: y.measurement_type, sets: y.sets ?? 1, target: Number(y.target ?? 0), rest: y.rest_seconds, notes: y.notes ?? '' })) })),
    templates: (t.data as any[]).map(x => ({ id: x.id, name: x.name, drillIds: (td.data as any[]).filter(y => y.template_id === x.id).map(y => y.drill_id) })),
  };
}
export async function pushSkill(db: SupabaseClient, s: Skill) {
  const { error } = await db.rpc('save_skill', { p: { id: s.id, name: s.name, notes: s.notes, archived: s.archived, current_stage_id: s.currentStageId,
    stages: s.stages.map(g => ({ id: g.id, name: g.name, achieved_on: g.achievedOn, notes: g.notes })),
    drills: s.drills.map(d => ({ id: d.id, name: d.name, type: d.type, sets: d.sets, target: d.target, rest: d.rest, notes: d.notes })) } });
  if (error) throw error;
}
export async function removeSkill(db: SupabaseClient, id: string) { const { error } = await db.from('skills').delete().eq('id', id); if (error) throw error; }
export async function pushTemplate(db: SupabaseClient, t: Template) { const { error } = await db.rpc('save_skill_template', { p: { id: t.id, name: t.name, drills: t.drillIds } }); if (error) throw error; }
export async function removeTemplate(db: SupabaseClient, id: string) { const { error } = await db.from('skill_session_templates').delete().eq('id', id); if (error) throw error; }
export async function pushPlan(db: SupabaseClient, plan: (string | null)[]) { const { error } = await db.rpc('save_skill_weekly_plan', { p_days: plan }); if (error) throw error; }

export const friendlySkillError = (e: any) => {
  const m = String(e?.message || e || '');
  if (!e?.code && /failed to fetch|network|load failed/i.test(m)) return 'You seem to be offline. Skill changes need a connection: connect and try again.';
  if (/schema cache|save_skill|does not exist|skill_ref|drill_ref/i.test(m)) return 'Skills aren’t set up on the server yet. Run the 006_skills.sql migration in Supabase.';
  return 'Couldn’t save: ' + m;
};

// Device copy so the pages open instantly and read offline. Editing needs a connection (records of finished sessions do not).
export type SkillCache = { data: SkillData; week: import('./session').WeekMap; weekOf: string };
const key = (uid: string) => `calix:skills:${uid}`;
export const readSkillCache = (uid: string): SkillCache | null => { try { const c = JSON.parse(localStorage.getItem(key(uid)) || 'null'); return c && c.data && Array.isArray(c.data.skills) ? c : null; } catch { return null; } };
export const writeSkillCache = (uid: string, c: SkillCache) => { try { localStorage.setItem(key(uid), JSON.stringify(c)); } catch {} };
