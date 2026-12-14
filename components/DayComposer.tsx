'use client';
import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { DayDraft, MAX_BLOCKS, applyPlus, blockName, compositionOf, dayProblem, enterAction, move, suggest } from '@/lib/blocks';
import { Workout } from '@/lib/workouts';

// One training day: the chosen blocks (reorder / remove) and a text box with suggestions from SAVED blocks only. Typing "+" starts the next block.
export default function DayComposer({ label, draft, onChange, workouts, showError }: { label: string; draft: DayDraft; onChange: (d: DayDraft) => void; workouts: Workout[]; showError: boolean }) {
  const uid = useId(); const [open, setOpen] = useState(false); const [note, setNote] = useState('');      // note = why Enter did not add a block
  const chosen = compositionOf(draft.ids, workouts); const sug = suggest(workouts, draft.text, draft.ids);
  const problem = showError ? dayProblem(draft, workouts) : null;
  const pick = (w: Workout) => { setNote(''); onChange({ ...draft, ids: [...draft.ids, w.id], text: '' }); };
  const canAdd = draft.ids.length < MAX_BLOCKS;
  return (<div className="stack" style={{ gap: 8 }}>
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <label htmlFor={uid} style={{ fontWeight: 600 }}>{label}</label>
      <button type="button" className="chipbtn" aria-pressed={draft.rest} onClick={() => onChange(draft.rest ? { rest: false, ids: [], text: '' } : { rest: true, ids: [], text: '' })}>Rest</button>
    </div>
    {draft.rest ? <p className="muted">Rest day</p> : (<>
      {chosen.length > 0 && <ul className="stack" style={{ gap: 6, listStyle: 'none', padding: 0, margin: 0 }} aria-label={`${label} workout blocks`}>
        {chosen.map((w, i) => (<li key={w.id} className="row" style={{ gap: 6 }}>
          <span className="chip grow" style={{ justifyContent: 'flex-start' }}>{i > 0 && <span aria-hidden="true">+&nbsp;</span>}{blockName(w.name)}{w.exercises.length === 0 && <span className="muted" style={{ fontSize: 12 }}>&nbsp;(no exercises yet)</span>}</span>
          <button type="button" className="iconbtn" aria-label={`Move ${blockName(w.name)} up`} disabled={i === 0} onClick={() => onChange({ ...draft, ids: move(draft.ids, i, -1) })}><ChevronUp size={16} strokeWidth={1.5} /></button>
          <button type="button" className="iconbtn" aria-label={`Move ${blockName(w.name)} down`} disabled={i === chosen.length - 1} onClick={() => onChange({ ...draft, ids: move(draft.ids, i, 1) })}><ChevronDown size={16} strokeWidth={1.5} /></button>
          <button type="button" className="iconbtn" aria-label={`Remove ${blockName(w.name)}`} onClick={() => onChange({ ...draft, ids: draft.ids.filter(x => x !== w.id) })}><X size={16} strokeWidth={1.5} /></button>
        </li>))}</ul>}
      {canAdd && (<div style={{ position: 'relative' }}>
        <input id={uid} className="txtinp" role="combobox" aria-expanded={open && sug.length > 0} aria-controls={uid + '-list'} aria-autocomplete="list" autoComplete="off" autoCapitalize="characters"
          value={draft.text} placeholder={chosen.length ? 'Type + to add another block' : 'Type a workout name'} maxLength={60}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={e => { setNote(''); onChange(applyPlus(draft, workouts, e.target.value)); }}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); const a = enterAction(draft, workouts); if (a.pick) pick(a.pick); else setNote(a.message ?? ''); }
            if (e.key === 'Escape') setOpen(false);
          }} />
        {open && sug.length > 0 && <ul id={uid + '-list'} role="listbox" className="card" style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, margin: '4px 0 0', padding: 4, listStyle: 'none', maxHeight: 220, overflowY: 'auto' }}>
          {sug.map(w => (<li key={w.id} role="option" aria-selected={false}>
            <button type="button" className="btn" style={{ width: '100%', justifyContent: 'flex-start', border: 0 }} onMouseDown={e => e.preventDefault()} onClick={() => pick(w)}>{blockName(w.name)}<span className="muted" style={{ fontSize: 12 }}>&nbsp;· {w.exercises.length} {w.exercises.length === 1 ? 'exercise' : 'exercises'}</span></button></li>))}
        </ul>}
      </div>)}
      {!canAdd && <p className="muted" style={{ fontSize: 13 }}>A day can combine up to {MAX_BLOCKS} blocks.</p>}
    </>)}
    {(note || problem) && <p role="alert" className="err" style={{ fontSize: 13 }}>{note || problem}</p>}
  </div>);
}
