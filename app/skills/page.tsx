'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Play, Plus } from 'lucide-react';
import Shell from '@/components/Shell';
import { useSkills } from '@/components/SkillsProvider';
import { supabase } from '@/lib/supabase';
import { currentStage, friendlySkillError, pushPlan, templateExercises } from '@/lib/skills';
import { DAY_NAMES } from '@/lib/routine';

type Tab = 'skills' | 'sessions' | 'schedule';
function Skills() {
  const q = useSearchParams().get('tab'); const [tab, setTab] = useState<Tab>(q === 'sessions' || q === 'schedule' ? q : 'skills');
  const { data, ready, reload } = useSkills(); const [archived, setArchived] = useState(false);
  const [plan, setPlan] = useState<(string | null)[]>(data.plan); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => setPlan(data.plan), [data.plan]);
  const skills = data.skills.filter(s => archived || !s.archived);
  async function savePlan(next: (string | null)[]) {
    setPlan(next); setMsg(''); if (!supabase) return; setBusy(true);
    try { await pushPlan(supabase, next); await reload(); setMsg('Saved. This applies to future days only; sessions already recorded are not changed.'); } catch (e) { setMsg(friendlySkillError(e)); setPlan(data.plan); } finally { setBusy(false); }
  }
  return (<Shell>
    <h1>Skills</h1>
    <div className="seg sec" role="group" aria-label="Skills section">
      {(['skills', 'sessions', 'schedule'] as Tab[]).map(t => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t === 'skills' ? 'Skills' : t === 'sessions' ? 'Sessions' : 'Schedule'}</button>)}</div>

    {tab === 'skills' && <div className="sec stack">
      {!ready && <p className="muted">Loading…</p>}
      {ready && skills.length === 0 && <div className="card skill"><h2>No skills yet</h2><p className="muted" style={{ marginTop: 4 }}>Add a skill such as Handstand or Planche, then add your own stages and drills. Nothing is preset.</p></div>}
      {skills.map(s => { const st = currentStage(s); return (<Link key={s.id} href={`/skill?id=${s.id}`} className="card skill" style={{ display: 'block' }}>
        <h2>{s.name}</h2><p className="muted" style={{ fontSize: 13 }}>{s.drills.length} {s.drills.length === 1 ? 'drill' : 'drills'} · {s.stages.length} {s.stages.length === 1 ? 'stage' : 'stages'}</p>
        <div className="chips" style={{ marginTop: 8 }}>{st ? <span className="chip">Stage: {st.name}</span> : <span className="chip">No current stage</span>}{s.archived && <span className="chip warn">Archived</span>}</div></Link>); })}
      <Link className="btn primary" href="/skill?id=new"><Plus size={18} strokeWidth={1.5} /> New skill</Link>
      {data.skills.some(s => s.archived) && <button className="link" onClick={() => setArchived(a => !a)}>{archived ? 'Hide archived skills' : 'Show archived skills'}</button>}</div>}

    {tab === 'sessions' && <div className="sec stack">
      {ready && data.templates.length === 0 && <div className="card skill"><h2>No skill sessions yet</h2><p className="muted" style={{ marginTop: 4 }}>A skill session is a list of your drills in the order you want to train them.</p></div>}
      {data.templates.map(t => { const ex = templateExercises(data, t); return (<div key={t.id} className="card skill">
        <Link href={`/skill-session?id=${t.id}`} style={{ display: 'block' }}><h2>{t.name}</h2>
          <p className="muted" style={{ fontSize: 13 }}>{ex.length ? `${ex.length} ${ex.length === 1 ? 'drill' : 'drills'}: ${ex.slice(0, 3).map(e => e.name).join(', ')}${ex.length > 3 ? '…' : ''}` : 'No drills yet'}</p>
          {ex.length === 0 && <span className="chip warn" style={{ marginTop: 8 }}>Setup required</span>}</Link>
        {ex.length > 0 && <Link className="btn" style={{ marginTop: 12, width: '100%' }} href={`/train?s=${t.id}`}><Play size={18} strokeWidth={1.5} /> Start now (doesn’t change your schedule)</Link>}</div>); })}
      <Link className="btn primary" href="/skill-session?id=new"><Plus size={18} strokeWidth={1.5} /> New skill session</Link></div>}

    {tab === 'schedule' && <div className="sec stack">
      <p className="muted">Your weekly skill schedule is separate from your physique routine. Changing it affects future days only.</p>
      {data.templates.length === 0 && <p className="muted">Create a skill session first, then schedule it here.</p>}
      {DAY_NAMES.map((d, i) => (<div className="row card" key={d} style={{ gap: 12 }}><label htmlFor={`d${i}`} style={{ width: 96 }}>{d}</label>
        <select id={`d${i}`} className="input grow" disabled={busy || data.templates.length === 0} value={plan[i] ?? ''} onChange={e => savePlan(plan.map((x, j) => (j === i ? e.target.value || null : x)))}>
          <option value="">No skill session</option>{data.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>))}
      {msg && <p role="status" className="muted" style={{ fontSize: 13 }}>{msg}</p>}</div>}
  </Shell>);
}
export default function Page() { return <Suspense fallback={null}><Skills /></Suspense>; }
