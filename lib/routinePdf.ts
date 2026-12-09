// Routine PDFs: the CURRENT saved routine only (weekly structure, workouts, skill progression, skill sessions). No history, records, journal or measurements ever go in here.
import { Pdf } from './pdf';
import { DAY_NAMES, WeeklyRoutine } from './routine';
import { Exercise, MTYPES, Workout, MType } from './workouts';
import { SkillData, currentStage, findDrill } from './skills';

const label = (t: MType) => MTYPES.find(m => m.value === t)?.label ?? t;
const unit = (t: MType) => MTYPES.find(m => m.value === t)?.unit ?? '';
const val = (v: number, t: MType) => { const u = unit(t); return u ? `${v} ${u}` : `${v}`; };
const restText = (r: number | null) => (r === null ? 'default rest' : `${r} s rest`);
const stamp = () => new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' });
const newDoc = (title: string) => new Pdf(title, `CALIX  |  ${title}  |  ${stamp()}`);

function exerciseBlock(d: Pdf, n: number, e: Exercise) {
  d.h3(`${n}. ${e.name}`);
  d.muted(`${label(e.type)}  |  ${e.sets.length} ${e.sets.length === 1 ? 'set' : 'sets'}  |  ${restText(e.rest)}`, 12);
  d.row('Targets', e.sets.map((s, i) => `Set ${i + 1}: ${val(s, e.type)}`).join('   '), 70);
  if (e.notes.trim()) d.row('Notes', e.notes.trim(), 70);
  d.gap(5);
}
function workoutBlock(d: Pdf, w: Workout, days: string[]) {
  d.h2(w.name);
  if (days.length) d.muted(`Scheduled: ${days.join(', ')}`);
  if (w.notes.trim()) d.para(w.notes.trim(), { size: 10.5, after: 4 });
  if (!w.exercises.length) d.muted('No exercises added yet.');
  w.exercises.forEach((e, i) => exerciseBlock(d, i + 1, e));
}

// scope 'all' = weekly structure + every workout; otherwise one workout id.
export function physiquePdf(routine: WeeklyRoutine | null, workouts: Workout[], scope: 'all' | string): Uint8Array {
  const only = scope === 'all' ? null : workouts.find(w => w.id === scope) ?? null;
  const d = newDoc(only ? `Workout: ${only.name}` : 'Physique routine');
  if (only) {
    d.h1(only.name); d.muted('Physique workout');
    const days = routine ? routine.map((x, i) => (x.kind === 'workout' && x.name.toLowerCase() === only.name.toLowerCase() ? DAY_NAMES[i] : '')).filter(Boolean) : [];
    workoutBlock(d, only, days); return d.build();
  }
  d.h1('Physique routine'); d.muted('Weekly structure and workouts, as saved in CALIX');
  d.h2('Weekly structure');
  DAY_NAMES.forEach((n, i) => { const x = routine?.[i]; d.row(n, x?.kind === 'workout' ? x.name : 'Rest day'); });
  const shown = new Set<string>();
  const order = [...(routine ?? []).flatMap(x => (x.kind === 'workout' ? [x.name.toLowerCase()] : [])), ...workouts.map(w => w.name.toLowerCase())];
  for (const key of order) {
    if (shown.has(key)) continue; shown.add(key); const w = workouts.find(x => x.name.toLowerCase() === key); if (!w) continue;
    workoutBlock(d, w, routine ? routine.map((x, i) => (x.kind === 'workout' && x.name.toLowerCase() === key ? DAY_NAMES[i] : '')).filter(Boolean) : []);
  }
  return d.build();
}

// kind 'progression' = skills with stages and drills; 'training' = skill sessions and the skill weekly schedule.
export function skillPdf(data: SkillData, kind: 'progression' | 'training'): Uint8Array {
  const d = newDoc(kind === 'progression' ? 'Skill progression' : 'Skill training');
  if (kind === 'progression') {
    d.h1('Skill progression'); d.muted('Skills, stages and drills, as saved in CALIX');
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
  d.h1('Skill training'); d.muted('Skill sessions and the skill weekly schedule, as saved in CALIX');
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
