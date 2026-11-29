'use client';
import { useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { MTYPES, MType, unitOf } from '@/lib/workouts';
import { Drill, blankDrill } from '@/lib/skills';
// Bottom sheet to add or edit one drill of a skill. Editing a drill never changes past sessions: they keep their own copy.
export default function DrillSheet({ initial, defaults, onSave, onClose }: { initial: Drill | null; defaults: { set: number }; onSave: (d: Drill) => void; onClose: () => void }) {
  const [d, setD] = useState<Drill>(initial ?? blankDrill()); const [tried, setTried] = useState(false);
  const step = d.type === 'hold_time' ? 5 : 1, u = unitOf(d.type);
  const problem = !d.name.trim() ? 'Give the drill a name.' : !(d.sets >= 1 && d.sets <= 30) ? 'Sets must be between 1 and 30.' : !(d.target >= 0) ? 'Target must be a number.'
    : d.rest !== null && (d.rest < 0 || d.rest > 3600) ? 'Rest must be between 0 and 3600 seconds.' : '';
  return (<div className="overlay" onClick={onClose}><div className="sheet stack" role="dialog" aria-label={initial ? 'Edit drill' : 'New drill'} onClick={e => e.stopPropagation()}>
    <div className="row"><h2 className="grow">{initial ? 'Edit drill' : 'New drill'}</h2><button className="iconbtn" aria-label="Close" onClick={onClose}><X size={20} strokeWidth={1.5} /></button></div>
    <div className="stack"><label htmlFor="dn">Drill name</label><input id="dn" className="input" maxLength={80} placeholder="e.g. Wall-facing hold" value={d.name} onChange={e => setD({ ...d, name: e.target.value })} /></div>
    <div className="stack"><label htmlFor="dt">Measured in</label>
      <select id="dt" className="input" value={d.type} onChange={e => setD({ ...d, type: e.target.value as MType })}>{MTYPES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
      {initial && initial.type !== d.type && <span className="muted" style={{ fontSize: 13 }}>Records are kept per measurement type, so changing this starts a new record for the drill. Your earlier records stay as they are.</span>}</div>
    <div className="stack"><label htmlFor="ds">Sets</label><div className="stepper">
      <button className="iconbtn" aria-label="Fewer sets" onClick={() => setD({ ...d, sets: Math.max(1, d.sets - 1) })}><Minus size={18} strokeWidth={1.5} /></button>
      <input id="ds" className="input" inputMode="numeric" value={d.sets} onChange={e => setD({ ...d, sets: Number(e.target.value.replace(/\D/g, '') || 0) })} />
      <button className="iconbtn" aria-label="More sets" onClick={() => setD({ ...d, sets: Math.min(30, d.sets + 1) })}><Plus size={18} strokeWidth={1.5} /></button></div></div>
    <div className="stack"><label htmlFor="dg">Target per set{u ? ` (${u})` : ''}</label><div className="stepper">
      <button className="iconbtn" aria-label="Lower target" onClick={() => setD({ ...d, target: Math.max(0, d.target - step) })}><Minus size={18} strokeWidth={1.5} /></button>
      <input id="dg" className="input" inputMode="decimal" value={Number.isFinite(d.target) ? d.target : ''} onChange={e => setD({ ...d, target: Math.max(0, Number(e.target.value.replace(',', '.') || 0)) })} />
      <button className="iconbtn" aria-label="Raise target" onClick={() => setD({ ...d, target: d.target + step })}><Plus size={18} strokeWidth={1.5} /></button></div></div>
    <div className="stack"><label htmlFor="dr">Rest after each set (seconds)</label>
      <input id="dr" className="input" inputMode="numeric" placeholder={`Default (${defaults.set}s)`} value={d.rest ?? ''} onChange={e => setD({ ...d, rest: e.target.value === '' ? null : Number(e.target.value) })} /></div>
    <div className="stack"><label htmlFor="do">Notes (optional)</label><textarea id="do" className="input" maxLength={500} value={d.notes} onChange={e => setD({ ...d, notes: e.target.value })} /></div>
    {tried && problem && <p role="alert" className="err">{problem}</p>}
    <button className="btn primary" onClick={() => { if (problem) { setTried(true); return; } onSave({ ...d, name: d.name.trim() }); }}>{initial ? 'Save changes' : 'Add drill'}</button>
  </div></div>);
}
