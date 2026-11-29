'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import Shell from '@/components/Shell';
import DrillSheet from '@/components/DrillSheet';
import { useApp } from '@/components/AppProvider';
import { useSkills } from '@/components/SkillsProvider';
import { supabase } from '@/lib/supabase';
import { Drill, Skill, blankSkill, blankStage, drillExercise, friendlySkillError, pushSkill, removeSkill } from '@/lib/skills';
import { Prior, fetchPrior, isoDate, priorKeyOf } from '@/lib/session';
import { unitOf } from '@/lib/workouts';

const move = <T,>(a: T[], i: number, d: -1 | 1) => { const b = [...a]; [b[i], b[i + d]] = [b[i + d], b[i]]; return b; };

function Editor() {
  const router = useRouter(); const id = useSearchParams().get('id') ?? '';
  const { uid, defaults } = useApp(); const { data, ready, reload } = useSkills();
  const [draft, setDraft] = useState<Skill | null>(null); const saved = useRef(''); const [sheet, setSheet] = useState<null | { index: number | null }>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [confirmDel, setConfirmDel] = useState(false);
  const [prior, setPrior] = useState<Record<string, Prior>>({});
  const isNew = id === 'new';
  useEffect(() => {        // load the draft once the skill list is available
    if (draft || !id) return;
    const s = isNew ? blankSkill() : data.skills.find(x => x.id === id);
    if (s && (isNew || ready)) { setDraft(structuredClone(s)); saved.current = isNew ? '' : JSON.stringify(s); }
  }, [id, isNew, data, ready, draft]);
  useEffect(() => {        // personal bests per drill, from finished sessions only
    if (!supabase || !uid || !draft || isNew) return;
    const items = draft.drills.map(d => drillExercise(draft, d)).map(e => ({ name: e.name, type: e.type, skill: e.skill, system: 'skill' as const }));
    if (items.length) fetchPrior(supabase, uid, items).then(setPrior);
  }, [uid, isNew, draft?.id, data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = useMemo(() => !!draft && JSON.stringify(draft) !== saved.current, [draft]);
  if (!draft) return <Shell>{ready || isNew ? <><h1>Skill not found</h1><Link className="btn sec" href="/skills">Back to skills</Link></> : <p className="muted">Loading…</p>}</Shell>;
  const set = (p: Partial<Skill>) => { setDraft({ ...draft, ...p }); setOk(''); };
  const problem = !draft.name.trim() ? 'Give the skill a name.' : draft.stages.some(s => !s.name.trim()) ? 'Every stage needs a name.' : '';
  async function save() {
    if (problem || !supabase || !draft) { setErr(problem || 'Not connected.'); return; } setBusy(true); setErr('');
    try { const d = { ...draft, name: draft.name.trim(), currentStageId: draft.stages.some(s => s.id === draft.currentStageId) ? draft.currentStageId : null };
      await pushSkill(supabase, d); await reload(); setDraft(d); saved.current = JSON.stringify(d); setOk('Saved.'); if (isNew) router.replace(`/skill?id=${d.id}`); }
    catch (e) { setErr(friendlySkillError(e)); } finally { setBusy(false); }
  }
  async function del() {
    if (!supabase) return; setBusy(true); setErr('');
    try { if (!isNew) await removeSkill(supabase, draft!.id); await reload(); router.replace('/skills'); } catch (e) { setErr(friendlySkillError(e)); setBusy(false); }
  }
  return (<Shell>
    <Link className="link" href="/skills"><ArrowLeft size={16} style={{ verticalAlign: -3 }} /> Skills</Link>
    <h1 style={{ marginTop: 8 }}>{isNew ? 'New skill' : draft.name || 'Skill'}</h1>
    <div className="sec card skill stack">
      <label htmlFor="sk">Skill name</label><input id="sk" className="input" maxLength={60} placeholder="e.g. Handstand" value={draft.name} onChange={e => set({ name: e.target.value })} />
      <label htmlFor="skn">Notes (optional)</label><textarea id="skn" className="input" maxLength={1000} value={draft.notes} onChange={e => set({ notes: e.target.value })} /></div>

    <div className="sec"><h2>Stages</h2><p className="muted" style={{ fontSize: 13 }}>You decide where you are. CALIX never moves you to the next stage by itself, and earlier stages are kept.</p>
      <div className="stack" style={{ marginTop: 8 }}>
        {draft.stages.map((g, i) => (<div className="card skill stack" key={g.id}>
          <div className="row"><input className="input grow" aria-label={`Stage ${i + 1} name`} maxLength={80} placeholder="Stage name" value={g.name} onChange={e => set({ stages: draft.stages.map(x => (x.id === g.id ? { ...x, name: e.target.value } : x)) })} />
            {draft.currentStageId === g.id && <span className="chip">Current</span>}</div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn" aria-pressed={draft.currentStageId === g.id} disabled={draft.currentStageId === g.id} onClick={() => set({ currentStageId: g.id })}>Set as current</button>
            <label className="muted" htmlFor={`ad${i}`} style={{ fontSize: 13 }}>Achieved on</label>
            <input id={`ad${i}`} type="date" className="input" style={{ width: 'auto' }} value={g.achievedOn ?? ''} onChange={e => set({ stages: draft.stages.map(x => (x.id === g.id ? { ...x, achievedOn: e.target.value || null } : x)) })} />
            {!g.achievedOn && <button className="link" onClick={() => set({ stages: draft.stages.map(x => (x.id === g.id ? { ...x, achievedOn: isoDate() } : x)) })}>Mark achieved today</button>}</div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="iconbtn" aria-label={`Move stage ${i + 1} up`} disabled={i === 0} onClick={() => set({ stages: move(draft.stages, i, -1) })}><ChevronUp size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Move stage ${i + 1} down`} disabled={i === draft.stages.length - 1} onClick={() => set({ stages: move(draft.stages, i, 1) })}><ChevronDown size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Remove stage ${i + 1}`} onClick={() => set({ stages: draft.stages.filter(x => x.id !== g.id), currentStageId: draft.currentStageId === g.id ? null : draft.currentStageId })}><Trash2 size={18} strokeWidth={1.5} /></button></div></div>))}
        <button className="btn" disabled={draft.stages.length >= 40} onClick={() => set({ stages: [...draft.stages, blankStage()] })}><Plus size={18} strokeWidth={1.5} /> Add stage</button></div></div>

    <div className="sec"><h2>Drills</h2><p className="muted" style={{ fontSize: 13 }}>Editing or removing a drill never changes sessions you already did.</p>
      <div className="stack" style={{ marginTop: 8 }}>
        {draft.drills.map((d, i) => { const e = drillExercise(draft, d), p = prior[priorKeyOf({ name: e.name, type: e.type, skill: e.skill, system: 'skill' })], u = unitOf(d.type); return (<div className="card skill" key={d.id}>
          <h2 style={{ wordBreak: 'break-word' }}>{d.name}</h2>
          <p className="muted" style={{ fontSize: 13 }}>{d.sets} {d.sets === 1 ? 'set' : 'sets'} × {d.target}{u ? ' ' + u : ''} · rest {d.rest ?? defaults.set}s{d.rest === null ? ' (default)' : ''}</p>
          {p && p.best !== null && <p className="muted" style={{ fontSize: 13 }}>Personal best {p.best}{u ? ' ' + u : ''}</p>}
          <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end' }}>
            <button className="iconbtn" aria-label={`Move ${d.name} up`} disabled={i === 0} onClick={() => set({ drills: move(draft.drills, i, -1) })}><ChevronUp size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Move ${d.name} down`} disabled={i === draft.drills.length - 1} onClick={() => set({ drills: move(draft.drills, i, 1) })}><ChevronDown size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Edit ${d.name}`} onClick={() => setSheet({ index: i })}><Pencil size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Remove ${d.name}`} onClick={() => set({ drills: draft.drills.filter(x => x.id !== d.id) })}><Trash2 size={18} strokeWidth={1.5} /></button></div></div>); })}
        <button className="btn" disabled={draft.drills.length >= 40} onClick={() => setSheet({ index: null })}><Plus size={18} strokeWidth={1.5} /> Add drill</button></div></div>

    <div className="sec card stack"><label className="row" htmlFor="arch" style={{ cursor: 'pointer' }}><input id="arch" type="checkbox" checked={draft.archived} onChange={e => set({ archived: e.target.checked })} style={{ width: 22, height: 22 }} />
      <span>Archive this skill (hide it from lists; nothing is deleted)</span></label></div>
    {err && <p role="alert" className="err sec">{err}</p>}{ok && !dirty && <p role="status" className="muted sec">{ok}</p>}
    <button className="btn primary sec" style={{ height: 56 }} disabled={busy || (!dirty && !isNew)} onClick={save}>{busy ? 'Saving…' : dirty || isNew ? 'Save skill' : 'Saved'}</button>
    {dirty && !isNew && <p className="muted" role="status" style={{ fontSize: 13, marginTop: 6 }}>You have unsaved changes.</p>}
    {!isNew && (confirmDel ? (<div className="card stack sec"><b>Delete “{draft.name}”?</b><p className="muted" style={{ fontSize: 13 }}>The skill, its stages and drills are removed from your setup. Sessions you already did keep their own copy of the names and results.</p>
      <button className="btn danger" disabled={busy} onClick={del}>Delete skill</button><button className="btn" onClick={() => setConfirmDel(false)}>Keep it</button></div>)
      : <button className="btn danger sec" onClick={() => setConfirmDel(true)}>Delete skill</button>)}
    {sheet && <DrillSheet initial={sheet.index === null ? null : draft.drills[sheet.index]} defaults={defaults} onClose={() => setSheet(null)}
      onSave={(d: Drill) => { set({ drills: sheet.index === null ? [...draft.drills, d] : draft.drills.map((x, j) => (j === sheet.index ? d : x)) }); setSheet(null); }} />}
  </Shell>);
}
export default function Page() { return <Suspense fallback={null}><Editor /></Suspense>; }
