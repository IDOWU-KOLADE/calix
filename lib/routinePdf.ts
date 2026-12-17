// Routine PDFs: the CURRENT saved routine only (weekly structure, workouts, skill progression, skill sessions). No history, records, journal or measurements ever go in here.
import { Pdf } from './pdf';
import { DAY_NAMES, WeeklyRoutine } from './routine';
import { Exercise, MTYPES, Workout, MType, findByName, upperName } from './workouts';
import { SkillData, currentStage, findDrill } from './skills';

const label = (t: MType) => MTYPES.find(m => m.value === t)?.label ?? t;
const unit = (t: MType) => MTYPES.find(m => m.value === t)?.unit ?? '';
const val = (v: number, t: MType) => { const u = unit(t); return u ? `${v} ${u}` : `${v}`; };
const restText = (r: number | null) => (r === null ? 'default rest' : `${r} s rest`);
// Title with the person's saved name (profile display name, exactly as typed). No name saved: the generic title is used.
const cleanName = (n?: string | null) => (n ?? '').trim();
export const namedTitle = (name: string | null | undefined, category: string, generic: string) => (cleanName(name) ? `${cleanName(name)}'s ${category}` : generic);
const stamp = () => new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' });
const newDoc = (title: string) => new Pdf(title, `CALIX  |  ${title}  |  ${stamp()}`);

const targetsText = (e: Exercise) => e.sets.map((s, i) => `Set ${i + 1}: ${val(s, e.type)}`).join('     ');
const exInfo = (e: Exercise) => `${label(e.type)}  |  ${e.sets.length} ${e.sets.length === 1 ? 'set' : 'sets'}  |  ${restText(e.rest)}`;
function exerciseBlock(d: Pdf, n: number, e: Exercise) {
  d.h3(`${n}. ${e.name}`);
  d.muted(exInfo(e), 12);
  d.row('Targets', targetsText(e), 70);
  if (e.notes.trim()) d.row('Notes', e.notes.trim(), 70);
  d.gap(5);
}
function workoutBlock(d: Pdf, w: Workout, days: string[]) {
  d.h2(upperName(w.name));
  if (days.length) d.muted(`Scheduled: ${days.join(', ')}`);
  if (w.notes.trim()) d.para(w.notes.trim(), { size: 10.5, after: 4 });
  if (!w.exercises.length) d.muted('No exercises added yet.');
  w.exercises.forEach((e, i) => exerciseBlock(d, i + 1, e));
}

// ---- Day-by-day plan: the weekly structure RESOLVED into the actual exercises (nothing is invented) ----
export type DaySection = { name: string; notes: string; exercises: Exercise[] };
export type DayPlan = { index: number; day: string; rest: boolean; title: string; sections: DaySection[]; missing: string };
export function buildDayPlan(routine: WeeklyRoutine | null, workouts: Workout[]): DayPlan[] {
  return DAY_NAMES.map((day, index) => {
    const d = routine?.[index];
    if (!d || d.kind === 'rest') return { index, day, rest: true, title: 'REST', sections: [], missing: '' };
    const ids = d.blocks?.length ? d.blocks : [findByName(workouts, d.name)?.id].filter((x): x is string => !!x);     // older saved weeks have names only
    const blocks = ids.map(id => workouts.find(w => w.id === id)).filter((w): w is Workout => !!w);
    const sections = blocks.map(w => ({ name: upperName(w.name), notes: w.notes, exercises: w.exercises }));          // same order as the weekly structure; exercises in their saved order
    return { index, day, rest: false, title: sections.length ? sections.map(x => x.name).join(' + ') : upperName(d.name), sections, missing: sections.length ? '' : d.name };
  });
}
const exHeight = (d: Pdf, n: number, e: Exercise) => d.hPara(`${n}. ${e.name}`, { size: 11.5, bold: true, after: 1 }) + d.hPara(exInfo(e), { size: 9.5, indent: 12, after: 1 }) + d.hRow(targetsText(e), 70) + (e.notes.trim() ? d.hRow(e.notes.trim(), 70) : 0) + 5;
const planHeight = (d: Pdf, p: DayPlan) => 34 + d.hPara(p.title, { size: 12.5, bold: true, after: 4 }) + (p.rest ? 20 : p.sections.reduce((h, s, si) => h + (p.sections.length > 1 ? 22 : 0) + (s.notes.trim() ? d.hPara(s.notes.trim(), { size: 9.5, after: 1 }) : 0)
  + (s.exercises.length ? s.exercises.reduce((n, e, i) => n + exHeight(d, i + 1, e), 0) : 18), 0) + 14);

// scope 'all' = weekly overview + the full exercises of EVERY training day; otherwise one workout id.
export function physiquePdf(routine: WeeklyRoutine | null, workouts: Workout[], scope: 'all' | string, name?: string | null): Uint8Array {
  const only = scope === 'all' ? null : workouts.find(w => w.id === scope) ?? null;
  const title = only ? namedTitle(name, 'Workout Routine', `Workout: ${only.name}`) : namedTitle(name, 'Physique Routine', 'Physique routine');
  const d = newDoc(title);
  if (only) {
    d.h1(cleanName(name) ? title : upperName(only.name)); d.muted(cleanName(name) ? `Workout: ${upperName(only.name)}` : 'Physique workout');
    const days = routine ? routine.map((x, i) => (x.kind === 'workout' && x.blocks?.includes(only.id) ? DAY_NAMES[i] : '')).filter(Boolean) : [];
    workoutBlock(d, only, days); return d.build();
  }
  const plan = buildDayPlan(routine, workouts);
  d.h1(title); d.muted('Your weekly training plan, with the exact exercises for every day');
  d.h2('Week at a glance');
  plan.forEach(p => d.row(p.day, p.rest ? 'REST' : p.title));
  d.gap(6); d.muted('Each training day below lists its exercises in the order of your weekly structure. Blocks that appear on several days are listed in full on each of those days.');
  for (const p of plan) {
    if (p.rest) { d.keep(planHeight(d, p)); d.gap(10); d.dayBar(p.day.toUpperCase(), 'REST DAY', 'REST'); d.muted('Rest day. No exercises.'); d.gap(6); continue; }
    d.gap(12); d.keep(planHeight(d, p));                                                        // keep a whole day on one page when it fits
    const first = p.sections[0]?.exercises[0];
    if (d.usable() < planHeight(d, p) && first) d.keep(34 + d.hPara(p.title, { size: 12.5, bold: true, after: 4 }) + 22 + exHeight(d, 1, first));   // long day: at least the heading and the first exercise stay together
    d.dayBar(p.day.toUpperCase(), 'TRAINING DAY', p.title); d.contLabel = `${p.day.toUpperCase()}: ${p.title} (continued)`;       // if the day runs onto another page, that page says which day it is
    if (p.missing) { d.muted(`The workout “${p.missing}” could not be found in your saved workouts, so no exercises can be listed. Check your weekly structure.`); d.contLabel = ''; continue; }
    p.sections.forEach((s, si) => {
      if (p.sections.length > 1) { const f = s.exercises[0]; d.keep(22 + (f ? exHeight(d, 1, f) : 18)); d.sectionBar(`SECTION ${si + 1}: ${s.name}`); }
      if (s.notes.trim()) d.muted(s.notes.trim());
      if (!s.exercises.length) d.muted('No exercises added to this workout yet.', 12);
      s.exercises.forEach((e, i) => { d.keep(exHeight(d, i + 1, e)); exerciseBlock(d, i + 1, e); });            // an exercise is never split across two pages
      d.gap(4);
    });
    d.contLabel = '';
  }
  return d.build();
}

// kind 'progression' = skills with stages and drills; 'training' = skill sessions and the skill weekly schedule.
export function skillPdf(data: SkillData, kind: 'progression' | 'training', name?: string | null): Uint8Array {
  const generic = kind === 'progression' ? 'Skill progression' : 'Skill training', title = namedTitle(name, 'Skills Routine', generic);
  const d = newDoc(title);
  if (kind === 'progression') {
    d.h1(title); d.muted(cleanName(name) ? 'Skill progression: skills, stages and drills, as saved in CALIX' : 'Skills, stages and drills, as saved in CALIX');
    const skills = data.skills.filter(s => !s.archived);
    if (!skills.length) d.para('No skills yet.');
    for (const s of skills) {
      d.h2(s.name); if (s.notes.trim()) d.para(s.notes.trim(), { size: 10.5, after: 4 });
      d.h3('Stages');
      if (!s.stages.length) d.muted('No stages set.', 12);
      const cur = currentStage(s);
      s.stages.forEach((g, i) => { d.row(`${i + 1}.`, `${g.name}${cur?.id === g.id ? '   (current stage)' : ''}`, 24); if (g.notes.trim()) d.muted(g.notes.trim(), 24); });
      d.gap(4); d.h3('Drills');
      if (!s.drills.length) d.muted('No drills set.', 12);
      s.drills.forEach((r, i) => { d.row(`${i + 1}.`, r.name, 24); d.muted(`${label(r.type)}  |  ${r.sets} x ${val(r.target, r.type)}  |  ${restText(r.rest)}`, 24); if (r.notes.trim()) d.muted(r.notes.trim(), 24); });
    }
    return d.build();
  }
  d.h1(title); d.muted(cleanName(name) ? 'Skill training: sessions and the skill weekly schedule, as saved in CALIX' : 'Skill sessions and the skill weekly schedule, as saved in CALIX');
  d.h2('Skill weekly schedule');
  DAY_NAMES.forEach((n, i) => d.row(n, data.templates.find(t => t.id === data.plan[i])?.name ?? 'No skill session'));
  for (const t of data.templates) {
    d.h2(t.name);
    const items = t.drillIds.map(id => findDrill(data, id)).filter((x): x is NonNullable<typeof x> => !!x);
    if (!items.length) d.muted('No drills in this session yet.');
    items.forEach((x, i) => { d.h3(`${i + 1}. ${x.drill.name}`); d.muted(`${x.skill.name}${currentStage(x.skill) ? ' (stage: ' + currentStage(x.skill)!.name + ')' : ''}  |  ${label(x.drill.type)}  |  ${x.drill.sets} x ${val(x.drill.target, x.drill.type)}  |  ${restText(x.drill.rest)}`, 12); if (x.drill.notes.trim()) d.muted(x.drill.notes.trim(), 12); });
  }
  if (!data.templates.length) d.para('No skill sessions yet.');
  return d.build();
}

export const pdfFileName = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'calix';
export async function shareOrDownloadPdf(name: string, bytes: Uint8Array, mode: 'share' | 'download') {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' }), file = new File([blob], name, { type: 'application/pdf' });
  const nav: any = navigator;
  if (mode === 'share' && nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], title: name }); return 'shared'; } catch (e: any) { if (e?.name === 'AbortError') return 'cancelled'; } }
  const { downloadBlob } = await import('./exportData'); downloadBlob(name, blob); return 'downloaded';
}
