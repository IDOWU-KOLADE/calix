'use client';
import { useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import ExerciseSheet from '@/components/ExerciseSheet';
import { Exercise } from '@/lib/workouts';
import { targetLine } from './words';
import { Mode, Prior, PriorItem, priorKeyOf } from '@/lib/session';
import { unitOf } from '@/lib/workouts';

export const priorText = (e: PriorItem, prior: Record<string, Prior>) => {
  const p = prior[priorKeyOf(e)]; if (!p?.prev) return '';
  const u = unitOf(e.type); return `Last time ${p.prev.sets.join(' / ')}${u ? ' ' + u : ''}${p.best !== null ? ` · best ${p.best}${u ? ' ' + u : ''}` : ''}`;
};

// PREPARE: review the plan, adjust it for this session only (the saved workout is never changed here), pick a recording mode, start.
export default function Prepare({ title, when, initial, recent, defaults, prior, mode0, onStart, onBack }: {
  title: string; when: string; initial: Exercise[]; recent: Exercise[]; defaults: { set: number; exercise: number }; prior: Record<string, Prior>;
  mode0: Mode; onStart: (exercises: Exercise[], mode: Mode) => void; onBack: () => void }) {
  const [ex, setEx] = useState<Exercise[]>(() => structuredClone(initial));
  const [mode, setMode] = useState<Mode>(mode0);
  const [sheet, setSheet] = useState<{ index: number | null } | null>(null);
  const move = (i: number, d: -1 | 1) => setEx(x => { const y = [...x]; [y[i], y[i + d]] = [y[i + d], y[i]]; return y; });
  const sets = ex.reduce((n, e) => n + e.sets.length, 0);
  return (<main className="shell">
    <button className="link" onClick={onBack}><ArrowLeft size={16} style={{ verticalAlign: -3 }} /> Back</button>
    <h1 style={{ marginTop: 8 }}>{title}</h1>
    <p className="muted" style={{ marginTop: 4 }}>{when} · {ex.length} {ex.length === 1 ? 'exercise' : 'exercises'} · {sets} sets</p>
    <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>Changes here apply to this session only. Your saved workout stays the same.</p>
    <div className="sec stack"><h2>How do you want to record it?</h2>
      <div className="seg" style={{ gridTemplateColumns: '1fr 1fr' }} role="group" aria-label="Recording mode">
        <button aria-pressed={mode === 'detailed'} onClick={() => setMode('detailed')}>Detailed</button>
        <button aria-pressed={mode === 'quick'} onClick={() => setMode('quick')}>Quick</button></div>
      <p className="muted" style={{ fontSize: 13 }}>{mode === 'detailed' ? 'You will see your target for each set and enter what you actually did.' : 'Tick off whole exercises. Quick mode doesn’t record reps or times, so it can’t create records or “last time” numbers.'}</p></div>
    <div className="sec"><h2>Exercises</h2>
      {ex.length === 0 && <p className="muted" style={{ marginTop: 6 }}>No exercises. Add at least one to start.</p>}
      <div className="stack" style={{ marginTop: 8 }}>
        {ex.map((e, i) => (<div key={e.id} className="stack" style={{ gap: 8 }}>
          {e.section && (i === 0 || ex[i - 1].section !== e.section) && <h2 className="chip" style={{ alignSelf: 'flex-start', marginTop: i === 0 ? 0 : 8 }}>{e.section}</h2>}
          <div className="card physique">
          <h2 style={{ wordBreak: 'break-word' }}>{i + 1}. {e.name}</h2>
          {(e as any).skill && <p className="muted" style={{ fontSize: 13 }}>{(e as any).skill.skillName}{(e as any).skill.stageName ? ` · ${(e as any).skill.stageName}` : ''}</p>}
          <p className="muted" style={{ fontSize: 14 }}>Target: {targetLine(e.sets.map(target => ({ target })), e.type)} · rest {e.rest ?? defaults.set} s{e.rest === null ? ' (default)' : ''}</p>
          {priorText(e, prior) && <p className="muted" style={{ fontSize: 13 }}>{priorText(e, prior)}</p>}
          {e.notes && <p className="muted" style={{ fontSize: 13 }}>{e.notes}</p>}
          <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
            <button className="iconbtn" aria-label={`Move ${e.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Move ${e.name} down`} disabled={i === ex.length - 1} onClick={() => move(i, 1)}><ChevronDown size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Edit ${e.name}`} onClick={() => setSheet({ index: i })}><Pencil size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Remove ${e.name}`} onClick={() => setEx(x => x.filter((_, j) => j !== i))}><Trash2 size={18} strokeWidth={1.5} /></button></div></div></div>))}
        <button className="btn" onClick={() => setSheet({ index: null })} disabled={ex.length >= 40}><Plus size={18} strokeWidth={1.5} /> Add exercise</button></div></div>
    <button className="btn primary sec" style={{ height: 56 }} disabled={ex.length === 0} onClick={() => onStart(ex, mode)}><Play size={18} strokeWidth={1.5} /> Start workout</button>
    {sheet && <ExerciseSheet initial={sheet.index === null ? null : ex[sheet.index]} recent={recent} defaults={defaults} onClose={() => setSheet(null)}
      onSave={e => { setEx(x => sheet.index === null ? [...x, e] : x.map((y, j) => (j === sheet.index ? { ...y, ...e } : y))); setSheet(null); }} />}
  </main>);
}
