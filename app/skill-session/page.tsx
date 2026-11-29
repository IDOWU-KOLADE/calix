'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import Shell from '@/components/Shell';
import { useSkills } from '@/components/SkillsProvider';
import { supabase } from '@/lib/supabase';
import { Template, findDrill, friendlySkillError, pushTemplate, removeTemplate } from '@/lib/skills';
import { newId, unitOf } from '@/lib/workouts';

function Editor() {
  const router = useRouter(); const id = useSearchParams().get('id') ?? ''; const isNew = id === 'new';
  const { data, ready, reload } = useSkills();
  const [draft, setDraft] = useState<Template | null>(null); const saved = useRef(''); const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => {
    if (draft || !id) return;
    const t = isNew ? { id: newId(), name: '', drillIds: [] } : data.templates.find(x => x.id === id);
    if (t && (isNew || ready)) { setDraft(structuredClone(t)); saved.current = isNew ? '' : JSON.stringify(t); }
  }, [id, isNew, data, ready, draft]);
  const dirty = useMemo(() => !!draft && JSON.stringify(draft) !== saved.current, [draft]);
  if (!draft) return <Shell>{ready || isNew ? <><h1>Skill session not found</h1><Link className="btn sec" href="/skills">Back to skills</Link></> : <p className="muted">Loading…</p>}</Shell>;
  const problem = !draft.name.trim() ? 'Give the session a name.' : '';
  const move = (i: number, d: -1 | 1) => { const b = [...draft.drillIds]; [b[i], b[i + d]] = [b[i + d], b[i]]; setDraft({ ...draft, drillIds: b }); };
  const toggle = (drillId: string) => setDraft({ ...draft, drillIds: draft.drillIds.includes(drillId) ? draft.drillIds.filter(x => x !== drillId) : [...draft.drillIds, drillId] });
  async function save() {
    if (problem || !supabase || !draft) { setErr(problem || 'Not connected.'); return; } setBusy(true); setErr('');
    try { const t = { ...draft, name: draft.name.trim() }; await pushTemplate(supabase, t); await reload(); setDraft(t); saved.current = JSON.stringify(t); router.replace('/skills?tab=sessions'); }
    catch (e) { setErr(friendlySkillError(e)); setBusy(false); }
  }
  async function del() { if (!supabase) return; setBusy(true); try { if (!isNew) await removeTemplate(supabase, draft!.id); await reload(); router.replace('/skills?tab=sessions'); } catch (e) { setErr(friendlySkillError(e)); setBusy(false); } }
  const live = data.skills.filter(s => !s.archived && s.drills.length > 0);
  return (<Shell>
    <Link className="link" href="/skills?tab=sessions"><ArrowLeft size={16} style={{ verticalAlign: -3 }} /> Skill sessions</Link>
    <h1 style={{ marginTop: 8 }}>{isNew ? 'New skill session' : draft.name || 'Skill session'}</h1>
    <div className="sec card skill stack"><label htmlFor="tn">Session name</label>
      <input id="tn" className="input" maxLength={60} placeholder="e.g. Handstand and L-sit" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
      <p className="muted" style={{ fontSize: 13 }}>A skill session is an ordered list of drills. You can mix drills from different skills.</p></div>
    <div className="sec"><h2>Drills in this session</h2>
      <div className="stack" style={{ marginTop: 8 }}>
        {draft.drillIds.length === 0 && <p className="muted">No drills yet.</p>}
        {draft.drillIds.map((did, i) => { const f = findDrill(data, did); if (!f) return null; const u = unitOf(f.drill.type); return (<div className="card skill" key={did}>
          <h2 style={{ wordBreak: 'break-word' }}>{i + 1}. {f.drill.name}</h2>
          <p className="muted" style={{ fontSize: 13 }}>{f.skill.name} · {f.drill.sets} × {f.drill.target}{u ? ' ' + u : ''}</p>
          <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end' }}>
            <button className="iconbtn" aria-label={`Move ${f.drill.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Move ${f.drill.name} down`} disabled={i === draft.drillIds.length - 1} onClick={() => move(i, 1)}><ChevronDown size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Remove ${f.drill.name}`} onClick={() => toggle(did)}><Trash2 size={18} strokeWidth={1.5} /></button></div></div>); })}
        <button className="btn" onClick={() => setPick(true)}><Plus size={18} strokeWidth={1.5} /> Add drills</button></div></div>
    {err && <p role="alert" className="err sec">{err}</p>}
    <button className="btn primary sec" style={{ height: 56 }} disabled={busy || (!dirty && !isNew)} onClick={save}>{busy ? 'Saving…' : 'Save skill session'}</button>
    {!isNew && (confirmDel ? (<div className="card stack sec"><b>Delete “{draft.name}”?</b><p className="muted" style={{ fontSize: 13 }}>It is removed from your skill schedule. Sessions you already did are kept.</p>
      <button className="btn danger" disabled={busy} onClick={del}>Delete skill session</button><button className="btn" onClick={() => setConfirmDel(false)}>Keep it</button></div>)
      : <button className="btn danger sec" onClick={() => setConfirmDel(true)}>Delete skill session</button>)}
    {pick && <div className="overlay" onClick={() => setPick(false)}><div className="sheet stack" role="dialog" aria-label="Add drills" onClick={e => e.stopPropagation()}>
      <div className="row"><h2 className="grow">Add drills</h2><button className="iconbtn" aria-label="Close" onClick={() => setPick(false)}><X size={20} strokeWidth={1.5} /></button></div>
      {live.length === 0 && <p className="muted">Add drills to a skill first.</p>}
      {live.map(s => (<div key={s.id} className="stack"><b>{s.name}</b>
        {s.drills.map(d => (<label key={d.id} className="setrow" htmlFor={`p${d.id}`} style={{ cursor: 'pointer' }}>
          <input id={`p${d.id}`} type="checkbox" checked={draft.drillIds.includes(d.id)} onChange={() => toggle(d.id)} style={{ width: 22, height: 22 }} /><span className="grow">{d.name}</span></label>))}</div>))}
      <button className="btn primary" onClick={() => setPick(false)}>Done</button></div></div>}
  </Shell>);
}
export default function Page() { return <Suspense fallback={null}><Editor /></Suspense>; }
