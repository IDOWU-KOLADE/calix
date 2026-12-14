'use client';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Correction, CorrectionInput, correctSession, fetchCorrections, friendlyError } from '@/lib/training';
import { SessionRow, fmtDateY } from '@/lib/stats';
import { FIELD_LABEL, STATUS, fmtDur, fmtVal, sessionTotals } from './shared';

// Summary first, then an expandable full breakdown. Limited editing: values, done flags and notes only.
// Date, name, status, order and targets can never change here. Every change keeps the original value in the correction history.
export default function SessionDetail({ s, onClose, onSaved }: { s: SessionRow; onClose: () => void; onSaved: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false), [edit, setEdit] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({}), [dones, setDones] = useState<Record<string, boolean>>({}), [exNotes, setExNotes] = useState<Record<string, string>>({}), [notes, setNotes] = useState(s.notes);
  const [log, setLog] = useState<Correction[] | null>(null), [showLog, setShowLog] = useState(false), [logErr, setLogErr] = useState('');
  const t = sessionTotals(s), st = STATUS[s.status];
  const loadLog = () => { if (!supabase) return; fetchCorrections(supabase, s.id).then(setLog).catch(e => { setLog([]); setLogErr(friendlyError(e, 'Correction history')); }); };
  useEffect(() => { if (t.edited) loadLog(); }, [s.id]);       // eslint-disable-line react-hooks/exhaustive-deps
  function begin() {
    const v: Record<string, string> = {}, d: Record<string, boolean> = {}, n: Record<string, string> = {};
    s.exercises.forEach(e => { n[e.id] = e.notes; e.sets.forEach(x => { v[x.id] = x.actual === null ? '' : String(x.actual); d[x.id] = x.done; }); });
    setVals(v); setDones(d); setExNotes(n); setNotes(s.notes); setErr(''); setOk(''); setOpen(true); setEdit(true);
  }
  async function save() {
    if (!supabase) return; setErr('');
    const exercises: CorrectionInput['exercises'] = [];
    for (const e of s.exercises) {
      const sets = [] as CorrectionInput['exercises'][number]['sets'];
      for (const x of e.sets) {
        const raw = (vals[x.id] ?? '').trim(), n = raw === '' ? null : Number(raw);
        if (n !== null && (!isFinite(n) || n < 0)) { setErr(`${e.name}, set ${x.n}: enter a number of 0 or more.`); return; }
        const patch: any = { set_id: x.id }; if (n !== x.actual) patch.actual = n; if (dones[x.id] !== x.done) patch.completed = dones[x.id];
        if (Object.keys(patch).length > 1) sets.push(patch);
      }
      const ex: any = { exercise_id: e.id, sets }; if ((exNotes[e.id] ?? '').trim() !== e.notes.trim()) ex.notes = exNotes[e.id] ?? '';
      if (sets.length || 'notes' in ex) exercises.push(ex);
    }
    const p: CorrectionInput = { session_id: s.id, exercises }; if (notes.trim() !== s.notes.trim()) p.notes = notes;
    if (!exercises.length && !('notes' in p)) { setErr('Nothing was changed.'); return; }
    setBusy(true);
    try { const r = await correctSession(supabase, p); await onSaved(); setEdit(false); setOk(`Saved ${r.changes} correction${r.changes === 1 ? '' : 's'}. Personal records were rechecked. The original values are kept in the correction history.`); loadLog(); }
    catch (e: any) { setErr(friendlyError(e, 'Saving a correction')); } finally { setBusy(false); }
  }
  const line = (c: Correction) => `${c.exercise ? c.exercise + (c.set ? `, set ${c.set}` : '') + ': ' : ''}${FIELD_LABEL[c.field] ?? c.field} ${c.old ?? '(none)'} → ${c.neu ?? '(none)'}`;
  return (<div className="overlay" onClick={busy ? undefined : onClose}>
    <div className="sheet stack" role="dialog" aria-label={`${s.name} session`} onClick={e => e.stopPropagation()}>
      <div className="row"><div className="grow"><h2 style={{ wordBreak: 'break-word' }}>{s.name}</h2>
        <p className="muted" style={{ fontSize: 13 }}>{s.system === 'skill' ? 'Skill' : 'Physique'} · {fmtDateY(s.date)}</p></div>
        <button className="iconbtn" aria-label="Close" disabled={busy} onClick={onClose}><X size={20} strokeWidth={1.5} /></button></div>
      <div className="chips"><span className={'pill ' + st.cls}>{st.text}</span>{s.rescheduledFrom && <span className="pill moved">Rescheduled</span>}{t.edited && <span className="chip">Corrected</span>}</div>
      <div className="stats3"><div><b className="num">{t.exDone}/{t.ex}</b><span>exercises done</span></div><div><b className="num">{t.setsDone}/{t.sets}</b><span>sets done</span></div><div><b className="num">{fmtDur(s.activeSeconds)}</b><span>duration</span></div></div>
      {s.rescheduledFrom && <p className="muted" style={{ fontSize: 13 }}>Moved here from {fmtDateY(s.rescheduledFrom)}.</p>}
      {s.status !== 'completed' && <p className="muted" style={{ fontSize: 13 }}>{s.status === 'partial' ? 'Partly done: the sets you finished still count toward your exercise progress and records, but this does not count as a completed session.' : 'Cancelled: the sets you finished are kept, but this does not count as a completed session.'}</p>}
      {!edit && s.notes && <div><p className="muted" style={{ fontSize: 12 }}>Session notes</p><p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{s.notes}</p></div>}
      {ok && <p role="status" className="muted">{ok}</p>}
      <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <ChevronUp size={18} strokeWidth={1.5} /> : <ChevronDown size={18} strokeWidth={1.5} />}{open ? 'Hide full breakdown' : 'Full breakdown'}</button>
      {open && <div className="stack">
        {s.exercises.length === 0 && <p className="muted">No exercises were recorded in this session.</p>}
        {s.exercises.map(e => (<div key={e.id} className={'card ' + (s.system === 'skill' ? 'skill' : 'physique')} style={{ padding: 12 }}>
          {e.section && (e.position === 0 || s.exercises[e.position - 1]?.section !== e.section) && <p className="chip" style={{ marginBottom: 6 }}>{e.section}</p>}
          <div className="row" style={{ justifyContent: 'space-between' }}><b style={{ wordBreak: 'break-word' }}>{e.skill ? `${e.skill} · ${e.name}` : e.name}</b><span className={'pill ' + (e.status === 'completed' ? 'ok' : e.status === 'skipped' ? 'skip' : 'partial')}>{e.status === 'completed' ? 'Done' : e.status === 'skipped' ? 'Skipped' : 'Not finished'}</span></div>
          {e.stage && <p className="muted" style={{ fontSize: 12 }}>Stage then: {e.stage}</p>}
          <div className="sets" role="table" aria-label={`${e.name} sets`}>
            {e.sets.map(x => (<div key={x.id} className="setrow" role="row">
              <span className="muted">Set {x.n}</span>
              <span className="muted">target {x.target === null ? '—' : fmtVal(e.type, x.target)}</span>
              {edit ? <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                  <input className="in num" style={{ width: 84 }} inputMode="decimal" aria-label={`${e.name} set ${x.n} actual`} placeholder={x.actual === null ? 'add' : ''} value={vals[x.id] ?? ''} onChange={ev => setVals({ ...vals, [x.id]: ev.target.value })} />
                  <label className="row muted" style={{ gap: 4, fontSize: 12 }}><input type="checkbox" checked={!!dones[x.id]} onChange={ev => setDones({ ...dones, [x.id]: ev.target.checked })} />Done</label></span>
                : <span className="num" style={{ textAlign: 'right' }}>{!x.done ? <span className="muted">not done</span> : x.actual === null ? <span className="muted">done · no value</span> : fmtVal(e.type, x.actual)}{x.edited && <span className="chip" style={{ marginLeft: 6 }}>edited</span>}</span>}
            </div>))}
          </div>
          {edit ? <textarea className="input" aria-label={`${e.name} notes`} placeholder="Exercise notes" value={exNotes[e.id] ?? ''} onChange={ev => setExNotes({ ...exNotes, [e.id]: ev.target.value })} />
            : e.notes && <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 14 }}>{e.notes}</p>}
          {edit && e.sets.some(x => x.actual === null && x.done) && <p className="muted" style={{ fontSize: 12 }}>Quick mode saved no numbers for this exercise. You can add them now; they are saved as corrections.</p>}
        </div>))}
        {edit && <div className="stack"><label className="muted" style={{ fontSize: 12 }} htmlFor="sn">Session notes</label><textarea id="sn" className="input" value={notes} onChange={e => setNotes(e.target.value)} /></div>}
      </div>}
      {edit ? <div className="stack">
          <p className="muted" style={{ fontSize: 13 }}>You can correct values, done marks and notes. The date, name, status and targets cannot be changed. Each change keeps the original in the correction history, and records are rechecked.</p>
          {err && <p role="alert" className="err">{err}</p>}
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save corrections'}</button>
          <button className="btn" disabled={busy} onClick={() => { setEdit(false); setErr(''); }}>Cancel</button></div>
        : <><button className="btn" onClick={begin}>Correct this session</button>{err && <p role="alert" className="err">{err}</p>}</>}
      {(t.edited || (log && log.length > 0)) && <div className="stack">
        <button className="btn" aria-expanded={showLog} onClick={() => { setShowLog(!showLog); if (!log) loadLog(); }}>{showLog ? 'Hide correction history' : 'Correction history'}</button>
        {showLog && (logErr ? <p className="err">{logErr}</p> : log === null ? <p className="muted">Loading…</p> : log.length === 0 ? <p className="muted">No corrections recorded.</p>
          : log.map(c => <p key={c.id} className="muted" style={{ fontSize: 13 }}><span className="num">{new Date(c.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span> · {line(c)}</p>))}</div>}
    </div></div>);
}
