'use client';
import { useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { Exercise, MTYPES, MType, blankExercise, newId, unitOf } from '@/lib/workouts';
export default function ExerciseSheet({ initial, recent, defaults, onSave, onClose }:
  { initial: Exercise | null; recent: Exercise[]; defaults: { set: number }; onSave: (e: Exercise) => void; onClose: () => void }) {
  const [e, setE] = useState<Exercise>(initial ?? blankExercise());
  const [tried, setTried] = useState(false);
  const step = e.type === 'hold_time' ? 5 : 1, u = unitOf(e.type);
  const setT = (i: number, v: number) => setE({ ...e, sets: e.sets.map((s, j) => (j === i ? Math.max(0, v) : s)) });
  const problem = !e.name.trim() ? 'Give the exercise a name.' : e.sets.length < 1 ? 'Add at least one set.'
    : e.sets.some(s => !Number.isFinite(s) || s < 0) ? 'Targets must be numbers.' : e.rest !== null && (e.rest < 0 || e.rest > 3600) ? 'Rest must be between 0 and 3600 seconds.' : '';
  return (<div className="overlay" onClick={onClose}>
    <div className="sheet stack" role="dialog" aria-label={initial ? 'Edit exercise' : 'New exercise'} onClick={ev => ev.stopPropagation()}>
      <div className="row"><h2 className="grow">{initial ? 'Edit exercise' : 'New exercise'}</h2>
        <button className="iconbtn" aria-label="Close" onClick={onClose}><X size={20} strokeWidth={1.5} /></button></div>
      {!initial && recent.length > 0 && <div className="stack"><span className="muted" style={{ fontSize: 13 }}>Reuse a previous exercise (optional)</span>
        <div className="chips">{recent.map(r => <button key={r.name} className="chipbtn" onClick={() => setE({ ...r, id: newId() })}>{r.name}</button>)}</div></div>}
      <div className="stack"><label htmlFor="exn">Exercise name</label>
        <input id="exn" className="input" maxLength={80} placeholder="e.g. Pull-ups" value={e.name} onChange={ev => setE({ ...e, name: ev.target.value })} /></div>
      <div className="stack"><label htmlFor="ext">Measured in</label>
        <select id="ext" className="input" value={e.type} onChange={ev => setE({ ...e, type: ev.target.value as MType })}>
          {MTYPES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}</select></div>
      <div className="stack"><div className="row"><h2 className="grow">Sets</h2>
        {e.sets.length > 1 && <button className="link" onClick={() => setE({ ...e, sets: e.sets.map(() => e.sets[0]) })}>Copy set 1 to all</button>}</div>
        {e.sets.map((v, i) => (<div className="stepper" key={i}>
          <button className="iconbtn" aria-label={`Decrease set ${i + 1}`} onClick={() => setT(i, v - step)}><Minus size={18} strokeWidth={1.5} /></button>
          <div className="row" style={{ gap: 6 }}><span className="muted" style={{ width: 48, whiteSpace: 'nowrap' }}>Set {i + 1}</span>
            <input className="input" aria-label={`Set ${i + 1} target`} inputMode="decimal" value={Number.isFinite(v) ? v : ''} onChange={ev => setT(i, Number(ev.target.value || 0))} />
            <span className="muted" style={{ minWidth: 40, fontSize: 13 }}>{u}</span></div>
          <button className="iconbtn" aria-label={`Increase set ${i + 1}`} onClick={() => setT(i, v + step)}><Plus size={18} strokeWidth={1.5} /></button>
          <button className="iconbtn" aria-label={`Remove set ${i + 1}`} disabled={e.sets.length < 2} onClick={() => setE({ ...e, sets: e.sets.filter((_, j) => j !== i) })}><Trash2 size={18} strokeWidth={1.5} /></button>
        </div>))}
        <button className="btn" disabled={e.sets.length >= 30} onClick={() => setE({ ...e, sets: [...e.sets, e.sets[e.sets.length - 1] ?? 10] })}><Plus size={18} strokeWidth={1.5} /> Add set</button></div>
      <div className="stack"><label htmlFor="exr">Rest after each set (seconds)</label>
        <input id="exr" className="input" inputMode="numeric" placeholder={`Default (${defaults.set}s)`} value={e.rest ?? ''}
          onChange={ev => setE({ ...e, rest: ev.target.value === '' ? null : Number(ev.target.value) })} />
        <span className="muted" style={{ fontSize: 13 }}>Leave blank to use your default.</span></div>
      <div className="stack"><label htmlFor="exo">Notes (optional)</label>
        <textarea id="exo" className="input" maxLength={500} value={e.notes} onChange={ev => setE({ ...e, notes: ev.target.value })} /></div>
      {tried && problem && <p role="alert" className="err">{problem}</p>}
      <button className="btn primary" onClick={() => { if (problem) { setTried(true); return; } onSave({ ...e, name: e.name.trim() }); }}>{initial ? 'Save changes' : 'Add exercise'}</button>
    </div></div>);
}
