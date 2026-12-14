'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import Shell from '@/components/Shell';
import ExerciseSheet from '@/components/ExerciseSheet';
import { useApp } from '@/components/AppProvider';
import { DAY_NAMES } from '@/lib/routine';
import { blockName, daysUsing } from '@/lib/blocks';
import { Exercise, Workout, newId, summary } from '@/lib/workouts';

function Editor() {
  const router = useRouter(); const id = useSearchParams().get('id') ?? '';
  const { workouts, routine, defaults, saveWorkout, deleteWorkout } = useApp();
  useEffect(() => { router.prefetch('/workouts'); }, [router]);   // so saving still returns to the list if the connection drops
  const existing = workouts.find(w => w.id === id);
  const [draft, setDraft] = useState<Workout | null>(() => existing ? structuredClone(existing) : id === 'new' ? { id: newId(), name: '', notes: '', exercises: [] } : null);
  const [sheet, setSheet] = useState<{ index: number | null } | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [confirmDel, setConfirmDel] = useState(false); const [note, setNote] = useState('');
  const recent = useMemo(() => { const m = new Map<string, Exercise>(); workouts.forEach(w => w.exercises.forEach(e => { if (!m.has(e.name.toLowerCase())) m.set(e.name.toLowerCase(), e); })); return [...m.values()].slice(0, 8); }, [workouts]);
  if (!draft) return <Shell><h1>Workout not found</h1><p className="muted sec">It may have been deleted.</p><Link className="btn sec" href="/workouts">Back to workouts</Link></Shell>;
  const isNew = id === 'new' || !existing;
  const dirty = isNew || JSON.stringify(draft) !== JSON.stringify(existing);
  const used = existing ? daysUsing(routine, existing.id) : [];
  const days = used.map(i => DAY_NAMES[i]);
  const alone = used.filter(i => { const d = routine?.[i]; return d?.kind === 'workout' && (d.blocks?.length ?? 1) <= 1; }).map(i => DAY_NAMES[i]);      // days that would become rest
  const move = (i: number, d: -1 | 1) => setDraft(w => { if (!w) return w; const x = [...w.exercises]; [x[i], x[i + d]] = [x[i + d], x[i]]; return { ...w, exercises: x }; });
  async function save() {
    if (!draft) return; setBusy(true); setError('');
    const r = await saveWorkout({ ...draft, name: draft.name.trim() });
    setBusy(false); if (!r.ok) { setError(r.error || 'Could not save.'); return; }
    if (r.sync === 'pending') { setNote('Saved on this device. It will sync when you’re back online.'); return; }   // offline: stay here, the list page may not be loadable
    router.push('/workouts');
  }
  async function del() { if (!existing) return; setBusy(true); const r = await deleteWorkout(existing.id); setBusy(false); if (!r.ok) { setError(r.error || 'Could not delete.'); return; }
    if (r.sync === 'pending') { setNote('Deleted on this device. It will sync when you’re back online.'); setConfirmDel(false); return; }
    router.push('/workouts'); }
  return (<Shell>
    <button className="link" onClick={() => { if (dirty && !isNew && !confirm('Discard your unsaved changes?')) return; router.push('/workouts'); }}><ArrowLeft size={16} style={{ verticalAlign: -3 }} /> Workouts</button>
    <h1 style={{ marginTop: 8 }}>{isNew ? 'New workout' : 'Edit workout'}</h1>
    {days.length > 0 && <p className="muted" style={{ marginTop: 4 }}>Repeats every {days.join(', ')}. Changes here update every future session.</p>}
    <div className="sec stack"><label htmlFor="wn">Workout name</label>
      <input id="wn" className="input" maxLength={60} placeholder="e.g. LEG A" style={{ textTransform: 'uppercase' }} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
      <label htmlFor="wo">Notes (optional)</label>
      <textarea id="wo" className="input" maxLength={500} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} /></div>
    <div className="sec"><h2>Exercises</h2>
      {draft.exercises.length === 0 && <p className="muted" style={{ marginTop: 6 }}>No exercises yet. Add your first one.</p>}
      <div className="stack" style={{ marginTop: 8 }}>
        {draft.exercises.map((e, i) => (<div className="card physique" key={e.id}>
          <div className="row"><div className="grow"><h2 style={{ wordBreak: 'break-word' }}>{i + 1}. {e.name}</h2>
            <p className="muted" style={{ fontSize: 13 }}>{summary(e)} · rest {e.rest ?? defaults.set}s{e.rest === null ? ' (default)' : ''}</p>
            {e.notes && <p className="muted" style={{ fontSize: 13 }}>{e.notes}</p>}</div></div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
            <button className="iconbtn" aria-label={`Move ${e.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Move ${e.name} down`} disabled={i === draft.exercises.length - 1} onClick={() => move(i, 1)}><ChevronDown size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Edit ${e.name}`} onClick={() => setSheet({ index: i })}><Pencil size={18} strokeWidth={1.5} /></button>
            <button className="iconbtn" aria-label={`Remove ${e.name}`} onClick={() => setDraft({ ...draft, exercises: draft.exercises.filter((_, j) => j !== i) })}><Trash2 size={18} strokeWidth={1.5} /></button></div>
        </div>))}
        <button className="btn" onClick={() => setSheet({ index: null })} disabled={draft.exercises.length >= 40}><Plus size={18} strokeWidth={1.5} /> Add exercise</button></div></div>
    {error && <p role="alert" className="err sec">{error}</p>}
    {note && <p role="status" className="muted sec">{note}</p>}
    <button className="btn primary sec" disabled={busy || !dirty || !draft.name.trim()} onClick={save}>{busy ? 'Saving…' : 'Save workout'}</button>
    {!isNew && !confirmDel && <button className="btn danger" style={{ marginTop: 12, width: '100%' }} onClick={() => setConfirmDel(true)}>Delete workout</button>}
    {confirmDel && <div className="card stack sec"><h2>Delete “{existing ? blockName(existing.name) : ''}”?</h2>
      <p className="muted">{days.length ? `It is removed from ${days.join(', ')}.${alone.length ? ` ${alone.join(', ')} will become rest ${alone.length > 1 ? 'days' : 'day'}.` : ''} ` : ''}Your past sessions and records are not affected.</p>
      <button className="btn danger" disabled={busy} onClick={del}>Delete workout</button><button className="btn" onClick={() => setConfirmDel(false)}>Keep it</button></div>}
    {sheet && <ExerciseSheet initial={sheet.index === null ? null : draft.exercises[sheet.index]} recent={recent} defaults={defaults} onClose={() => setSheet(null)}
      onSave={ex => { setDraft(w => w && ({ ...w, exercises: sheet.index === null ? [...w.exercises, ex] : w.exercises.map((x, j) => j === sheet.index ? ex : x) })); setSheet(null); }} />}
  </Shell>);
}
export default function Page() { return <Suspense fallback={null}><Editor /></Suspense>; }
