'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import Sheet, { Lbl } from '@/components/Sheet';
import { fmtVal } from '@/components/history/shared';
import { supabase } from '@/lib/supabase';
import { MTYPES, MType, unitOf } from '@/lib/workouts';
import type { Skill } from '@/lib/skills';
import { Sys, fmtDate, fmtDateY, iso, suggestMilestones } from '@/lib/stats';
import { Milestone, RecordRow, deleteManualRecord, deleteMilestone, dismissSuggestion, readDismissed, saveMilestone, saveRecord, writeError } from '@/lib/tables';

export default function Records({ uid, records, milestones, skills, reload, offline }: { uid: string; records: RecordRow[]; milestones: Milestone[]; skills: Skill[]; reload: () => Promise<void>; offline: boolean }) {
  const [rec, setRec] = useState<null | (Partial<RecordRow> & { isNew?: boolean })>(null), [ms, setMs] = useState<null | (Partial<Milestone> & { isNew?: boolean })>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [confirm, setConfirm] = useState(false), [dism, setDism] = useState(() => readDismissed(uid));
  const close = () => { setRec(null); setMs(null); setErr(''); setConfirm(false); };
  const sug = suggestMilestones({
    stageAchievements: skills.flatMap(k => k.stages.filter(s => s.achievedOn).map(s => ({ skill: k.name, stage: s.name, date: s.achievedOn! }))),
    records: records.map(r => ({ subject: r.subject, value: r.value, unit: unitOf(r.type) ? ' ' + unitOf(r.type) : '', date: r.date, system: r.system })),
    existingTitles: milestones.map(m => m.title), dismissed: dism, today: iso(new Date()) }).slice(0, 5);
  async function run(fn: () => Promise<void>, what: string) { if (!supabase) return; setBusy(true); setErr(''); try { await fn(); await reload(); close(); } catch (e: any) { setErr(writeError(e, what)); } finally { setBusy(false); } }
  const section = (sys: Sys) => { const list = records.filter(r => r.system === sys);
    return (<div className="stack"><h2>{sys === 'skill' ? 'Skill records' : 'Physique records'}</h2>
      {list.length === 0 ? <div className="card"><p className="muted">No {sys} records yet. Your first performance is a baseline. A record appears when you beat it.</p></div>
        : list.map(r => <div key={r.id} className={'card ' + (sys === 'skill' ? 'skill' : 'physique')} style={{ padding: 12 }}><div className="row" style={{ gap: 8 }}>
          <div className="grow" style={{ wordBreak: 'break-word' }}><b>{r.subject}</b><span className="muted" style={{ fontSize: 12, display: 'block' }}>{fmtDateY(r.date)}{r.manual ? ' · manual' : ''}</span>{r.note && <span className="muted" style={{ fontSize: 12, display: 'block' }}>{r.note}</span>}</div>
          <b className="num" style={{ whiteSpace: 'nowrap' }}>{fmtVal(r.type, r.value)}</b>
          <button className="iconbtn" aria-label={`Correct record ${r.subject}`} disabled={offline} onClick={() => { setErr(''); setRec(r); }}><Pencil size={16} strokeWidth={1.5} /></button></div></div>)}</div>); };
  const rv = rec, isEdit = !!rv?.id;
  return (<div className="stack">
    {offline && <p className="note" role="status">You’re offline. Showing saved data. Changes need a connection.</p>}
    <div className="row" style={{ gap: 8 }}><button className="btn grow" disabled={offline} onClick={() => setRec({ isNew: true, system: 'physique', type: 'reps', date: iso(new Date()), note: '', subject: '' })}><Plus size={18} strokeWidth={1.5} /> Add a record</button><button className="btn grow" disabled={offline} onClick={() => setMs({ isNew: true, date: iso(new Date()), title: '', note: '', skillId: null, source: 'manual' })}><Plus size={18} strokeWidth={1.5} /> Add milestone</button></div>
    <p className="muted" style={{ fontSize: 12 }}>A record is your best SINGLE performance, never a total. Records are found automatically when you save a workout. If one is wrong, correct it and it is marked as manual.</p>
    {section('physique')}{section('skill')}
    <div className="stack"><h2>Milestones</h2>
      {sug.length > 0 && <div className="card stack" style={{ padding: 12 }}><b style={{ fontSize: 14 }}>CALIX noticed (you decide)</b>
        {sug.map(s => <div key={s.id} className="stack" style={{ gap: 6 }}><div><span style={{ wordBreak: 'break-word' }}>{s.title}</span><span className="muted" style={{ fontSize: 12, display: 'block' }}>{s.why} · {fmtDate(s.date)}</span></div>
          <div className="row" style={{ gap: 8 }}><button className="btn grow" disabled={busy || offline} onClick={() => run(() => saveMilestone(supabase!, { title: s.title, date: s.date, skillId: skills.find(k => k.name === s.skill)?.id ?? null, note: '', source: 'suggested_accepted' }), 'Adding a milestone')}>Add it</button>
            <button className="btn grow" onClick={() => { dismissSuggestion(uid, s.id); setDism(readDismissed(uid)); }}>Not now</button></div></div>)}</div>}
      {milestones.length === 0 ? <div className="card"><p className="muted">No milestones yet. Add things like your first 30 s hold in your own words.</p></div>
        : milestones.map(m => <div key={m.id} className="card" style={{ padding: 12 }}><div className="row" style={{ gap: 8 }}><div className="grow" style={{ wordBreak: 'break-word' }}><b>{m.title}</b><span className="muted" style={{ fontSize: 12, display: 'block' }}>{fmtDateY(m.date)}{m.skillId ? ` · ${skills.find(k => k.id === m.skillId)?.name ?? 'skill'}` : ''}{m.source === 'suggested_accepted' ? ' · from a suggestion' : ''}</span>{m.note && <span className="muted" style={{ fontSize: 13, display: 'block' }}>{m.note}</span>}</div>
          <button className="iconbtn" aria-label={`Edit milestone ${m.title}`} disabled={offline} onClick={() => { setErr(''); setMs(m); }}><Pencil size={16} strokeWidth={1.5} /></button></div></div>)}</div>
    {rv && <Sheet title={isEdit ? 'Correct record' : 'Add a record'} onClose={close} busy={busy}>
      {!isEdit && <><div className="seg2" role="group" aria-label="System"><button aria-pressed={rv.system === 'physique'} onClick={() => setRec({ ...rv, system: 'physique' })}>Physique</button><button aria-pressed={rv.system === 'skill'} onClick={() => setRec({ ...rv, system: 'skill' })}>Skill</button></div>
        <Lbl id="rs">{rv.system === 'skill' ? 'Skill · drill (e.g. Handstand · Wall hold)' : 'Exercise name'}</Lbl><input id="rs" className="in" value={rv.subject ?? ''} onChange={e => setRec({ ...rv, subject: e.target.value })} />
        <Lbl id="rt">Measurement</Lbl><select id="rt" className="in" value={rv.type} onChange={e => setRec({ ...rv, type: e.target.value as MType })}>{MTYPES.filter(m => m.value !== 'custom').map(m => <option key={m.value} value={m.value}>{m.label}</option>)}</select></>}
      {isEdit && <p style={{ wordBreak: 'break-word' }}><b>{rv.subject}</b></p>}
      <Lbl id="rv">Value{unitOf(rv.type as MType) ? ` (${unitOf(rv.type as MType)})` : ''}</Lbl><input id="rv" className="in num" inputMode="decimal" value={rv.value ?? ''} onChange={e => setRec({ ...rv, value: e.target.value as any })} />
      <Lbl id="rd">Date</Lbl><input id="rd" className="in" type="date" max={iso(new Date())} value={rv.date ?? ''} onChange={e => setRec({ ...rv, date: e.target.value })} />
      <Lbl id="rn">Note (optional)</Lbl><textarea id="rn" className="input" value={rv.note ?? ''} onChange={e => setRec({ ...rv, note: e.target.value })} />
      {isEdit && !rv.manual && <p className="muted" style={{ fontSize: 12 }}>Saving marks this record as manually corrected. It is kept if records are recalculated later.</p>}
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={() => { const v = Number(rv.value); if (!isFinite(v) || v <= 0 || String(rv.value ?? '').trim() === '') { setErr('Enter a value above 0.'); return; } if (!isEdit && !(rv.subject ?? '').trim()) { setErr('Enter a name.'); return; } if (!rv.date) { setErr('Choose a date.'); return; }
        run(() => saveRecord(supabase!, { id: rv.id, system: rv.system as Sys, subject: rv.subject ?? '', type: rv.type as MType, value: v, date: rv.date!, note: rv.note ?? '' }), 'Saving a record'); }}>{busy ? 'Saving…' : 'Save'}</button>
      {isEdit && rv.manual && (confirm ? <button className="btn danger" disabled={busy} onClick={() => run(() => deleteManualRecord(supabase!, rv.id!), 'Deleting a record')}>Yes, delete this manual record</button> : <button className="btn danger" onClick={() => setConfirm(true)}>Delete this manual record</button>)}
      {isEdit && !rv.manual && <p className="muted" style={{ fontSize: 12 }}>Automatic records cannot be deleted. Correct the value instead, or correct the session it came from in History.</p>}</Sheet>}
    {ms && <Sheet title={ms.id ? 'Edit milestone' : 'Add milestone'} onClose={close} busy={busy}>
      <Lbl id="mt">What did you achieve?</Lbl><input id="mt" className="in" placeholder="e.g. First 30 s handstand" value={ms.title ?? ''} onChange={e => setMs({ ...ms, title: e.target.value })} />
      <Lbl id="md">Date</Lbl><input id="md" className="in" type="date" max={iso(new Date())} value={ms.date ?? ''} onChange={e => setMs({ ...ms, date: e.target.value })} />
      <Lbl id="mk">Skill (optional)</Lbl><select id="mk" className="in" value={ms.skillId ?? ''} onChange={e => setMs({ ...ms, skillId: e.target.value || null })}><option value="">None</option>{skills.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
      <Lbl id="mn">Note (optional)</Lbl><textarea id="mn" className="input" value={ms.note ?? ''} onChange={e => setMs({ ...ms, note: e.target.value })} />
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={() => { if (!(ms.title ?? '').trim()) { setErr('Enter a title.'); return; } if (!ms.date) { setErr('Choose a date.'); return; } run(() => saveMilestone(supabase!, { id: ms.id, title: ms.title!, date: ms.date!, skillId: ms.skillId ?? null, note: ms.note ?? '', source: ms.source ?? 'manual' }), 'Saving a milestone'); }}>{busy ? 'Saving…' : 'Save'}</button>
      {ms.id && (confirm ? <button className="btn danger" disabled={busy} onClick={() => run(() => deleteMilestone(supabase!, ms.id!), 'Deleting a milestone')}>Yes, delete this milestone</button> : <button className="btn danger" onClick={() => setConfirm(true)}>Delete milestone</button>)}</Sheet>}
  </div>);
}
