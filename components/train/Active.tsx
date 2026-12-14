'use client';
import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, List, Minus, Pause, Pencil, Play, Plus, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { Active, Prior, Rests, SessionStatus, addRest, allDone, completeSet, editSet, elapsedMs, endRest, exStatus, firstOpenSet, fmtClock, goTo, holdMs, pauseRest, pauseSession,
  quickToggle, restLeft, resumeRest, resumeSession, setExNote, skipExercise, startHold, totals, undoSet } from '@/lib/session';
import { unitOf } from '@/lib/workouts';
import { AlertPrefs, DEFAULT_PREFS, readAlertPrefs, unlockAudio, writeAlertPrefs } from '@/lib/alerts';
import { priorText } from './Prepare';

type Apply = (f: (a: Active) => Active) => void;
const STATUS_LABEL = { completed: 'Done', partial: 'In progress', skipped: 'Skipped', pending: 'To do' } as const;

function Value({ v, step, unit, onChange, label }: { v: number; step: number; unit: string; onChange: (n: number) => void; label: string }) {
  return (<div className="vstep">
    <button className="iconbtn big" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(0, +(v - step).toFixed(2)))}><Minus size={22} strokeWidth={1.5} /></button>
    <div className="vin"><input className="input num" aria-label={label} inputMode="decimal" value={Number.isFinite(v) ? v : ''} onChange={e => onChange(Math.max(0, Number(e.target.value.replace(',', '.') || 0)))} /><span className="muted">{unit}</span></div>
    <button className="iconbtn big" aria-label={`Increase ${label}`} onClick={() => onChange(+(v + step).toFixed(2))}><Plus size={22} strokeWidth={1.5} /></button></div>);
}

// TRAIN: the active workout screen. Large touch targets, glanceable numbers, everything persisted by the parent on every change.
export default function ActiveWorkout({ a, apply, now, defaults, prior, onFinish, onDiscard, onHome }: {
  a: Active; apply: Apply; now: number; defaults: Rests; prior: Record<string, Prior>;
  onFinish: (s: SessionStatus) => void; onDiscard: () => void; onHome: () => void }) {
  const [sheet, setSheet] = useState<null | 'finish' | 'list'>(null);
  const [edit, setEdit] = useState<null | { ex: number; set: number; v: number }>(null);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState<null | 'cancel' | 'discard'>(null);
  const [prefs, setPrefs] = useState<AlertPrefs>(DEFAULT_PREFS);
  const [msg, setMsg] = useState('');
  useEffect(() => setPrefs(readAlertPrefs()), []);
  const e = a.exercises[a.cur], paused = a.pausedAt !== null, t = totals(a);
  const step = e.type === 'hold_time' ? 5 : 1, u = unitOf(e.type), cs = firstOpenSet(e);
  const toggleSound = () => { const cur = readAlertPrefs(), p = { ...cur, sound: !cur.sound, vibrate: !cur.sound }; setPrefs(p); writeAlertPrefs(p); unlockAudio(); };
  const dk = (k: number) => `${a.cur}-${k}`;
  const done = (k: number, v: number | null) => { unlockAudio(); setMsg(''); apply(x => completeSet(x, a.cur, k, v, defaults, Date.now())); };
  const h = a.hold, holdHere = h && h.ex === a.cur ? h : null;
  const pr = priorText(e, prior);

  return (<main className="shell train">
    <div className="tbar">
      <button className="iconbtn big" aria-label="Finish or leave workout" onClick={() => { setConfirm(null); setSheet('finish'); }}><Flag size={20} strokeWidth={1.5} /></button>
      <div className="grow" style={{ textAlign: 'center' }}><div className="muted" style={{ fontSize: 13 }}>{a.name}{paused ? ' · paused' : ''}</div>
        <div className="clock" role="timer" aria-label="Session time">{fmtClock(elapsedMs(a, now))}</div>
        {a.rest && !paused && <div className="num" style={{ fontSize: 13, color: 'var(--accent-text)' }}>Rest {fmtClock(Math.ceil(restLeft(a.rest, now) / 1000) * 1000)}</div>}</div>
      <button className="iconbtn big" aria-label={paused ? 'Resume workout' : 'Pause workout'} onClick={() => apply(x => (paused ? resumeSession(x, Date.now()) : pauseSession(x, Date.now())))}>{paused ? <Play size={20} strokeWidth={1.5} /> : <Pause size={20} strokeWidth={1.5} />}</button>
      <button className="iconbtn" aria-label={prefs.sound ? 'Turn alerts off' : 'Turn alerts on'} onClick={toggleSound}>{prefs.sound ? <Volume2 size={18} strokeWidth={1.5} /> : <VolumeX size={18} strokeWidth={1.5} />}</button>
    </div>
    <p className="muted" style={{ fontSize: 13, textAlign: 'center', marginTop: 6 }}>{t.exercisesDone} of {t.exercises} exercises · {t.setsDone} of {t.sets} sets</p>

    {a.rest && <section className="card rest" aria-live="polite">
      <div className="row"><div className="grow"><div className="muted" style={{ fontSize: 13 }}>{a.rest.kind === 'exercise' ? 'Rest between exercises' : 'Rest'}{a.rest.endsAt === null ? ' · paused' : ''}</div>
        <div className="clock lime" role="timer" aria-label="Rest time left">{fmtClock(Math.ceil(restLeft(a.rest, now) / 1000) * 1000)}</div>
        <div className="muted" style={{ fontSize: 13 }}>{a.rest.label}</div></div></div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn grow" style={{ height: 52 }} disabled={paused} onClick={() => apply(x => (a.rest!.endsAt === null ? resumeRest(x, Date.now()) : pauseRest(x, Date.now())))}>{a.rest.endsAt === null ? <Play size={18} strokeWidth={1.5} /> : <Pause size={18} strokeWidth={1.5} />}{a.rest.endsAt === null ? 'Resume' : 'Pause'}</button>
        <button className="btn grow" style={{ height: 52 }} onClick={() => apply(x => addRest(x, 15, Date.now()))}><Plus size={18} strokeWidth={1.5} /> 15s</button>
        <button className="btn grow" style={{ height: 52 }} onClick={() => apply(endRest)}><SkipForward size={18} strokeWidth={1.5} /> Skip</button></div></section>}

    {paused ? <section className="card sec stack"><h2>Workout paused</h2><p className="muted">The session timer is stopped. Nothing else changes until you resume.</p>
      <button className="btn primary" style={{ height: 56 }} onClick={() => apply(x => resumeSession(x, Date.now()))}><Play size={18} strokeWidth={1.5} /> Resume workout</button></section> : (<>
    <section className="card physique sec stack">
      <div className="row"><span className="muted grow" style={{ fontSize: 13 }}>Exercise {a.cur + 1} of {a.exercises.length}</span><span className="chip">{STATUS_LABEL[exStatus(e)]}</span></div>
      {e.section && <span className="chip" style={{ alignSelf: 'flex-start' }}>{e.section}</span>}
      <h1 style={{ wordBreak: 'break-word' }}>{e.name}</h1>
      {e.info && <p className="muted" style={{ fontSize: 13 }}>{e.info}</p>}
      {pr && <p className="muted" style={{ fontSize: 13 }}>{pr}</p>}

      {a.mode === 'quick' ? (<>
        <p className="muted">{e.sets.length} {e.sets.length === 1 ? 'set' : 'sets'} · {e.sets.every(s => s.target === e.sets[0].target) ? e.sets[0].target : e.sets.map(s => s.target).join(' / ')}{u ? ' ' + u : ''}</p>
        <button className={'btn big ' + (exStatus(e) === 'completed' ? '' : 'primary')} style={{ height: 64, width: '100%' }} aria-pressed={exStatus(e) === 'completed'}
          onClick={() => { unlockAudio(); apply(x => quickToggle(x, a.cur, exStatus(e) !== 'completed', defaults, Date.now())); }}>
          <Check size={22} strokeWidth={1.5} /> {exStatus(e) === 'completed' ? 'Completed — tap to undo' : 'Mark exercise complete'}</button></>) : (
      <div className="stack">
        {e.sets.map((s, k) => {
          const cur = k === cs && !e.skipped; const key = dk(k);
          if (s.done) return (<div className="setrow done" key={k}><Check size={20} strokeWidth={1.5} /><div className="grow"><b>Set {k + 1}</b><div className="muted" style={{ fontSize: 13 }}>target {s.target}{u ? ' ' + u : ''}</div></div>
            <span className="num" style={{ fontSize: 20, fontWeight: 600 }}>{s.actual === null ? 'done' : `${s.actual}${u ? ' ' + u : ''}`}</span>
            <button className="iconbtn" aria-label={`Edit set ${k + 1}`} onClick={() => setEdit({ ex: a.cur, set: k, v: s.actual ?? s.target })}><Pencil size={18} strokeWidth={1.5} /></button></div>);
          if (!cur) return (<div className="setrow" key={k}><span style={{ width: 20 }} /><div className="grow"><b>Set {k + 1}</b><span className="muted"> · target {s.target}{u ? ' ' + u : ''}</span></div></div>);
          const isHold = e.type === 'hold_time', running = holdHere && holdHere.set === k;
          return (<div className="setrow current stack" key={k}>
            <div className="row"><b className="grow">Set {k + 1}</b><span className="muted">target {s.target}{u ? ' ' + u : ''}</span></div>
            {isHold && !manual[key] ? (running ? (<>
              <div className="clock lime" role="timer" aria-label="Hold time" style={{ textAlign: 'center', fontSize: 56 }}>{fmtClock(holdMs(holdHere!, now))}</div>
              <p className="muted" style={{ textAlign: 'center', fontSize: 13 }}>{holdHere!.alerted ? 'Target reached — keep going as long as you like.' : `Target ${s.target}s`}</p>
              <button className="btn primary" style={{ height: 64, width: '100%' }} onClick={() => { const secs = Math.max(1, Math.round(holdMs(holdHere!, Date.now()) / 1000)); setMsg(`Recorded ${secs}s for set ${k + 1}. Tap the set to correct it.`); done(k, secs); }}>Finish hold</button></>) : (<>
              <button className="btn primary" style={{ height: 64, width: '100%' }} disabled={!!h} onClick={() => { unlockAudio(); setMsg(''); apply(x => startHold(x, a.cur, k, Date.now())); }}>Start hold</button>
              <button className="link" onClick={() => setManual(m => ({ ...m, [key]: true }))}>Enter time manually</button></>)) : (<>
              <Value v={draft[key] ?? s.target} step={step} unit={u} label={`Set ${k + 1} actual`} onChange={n => setDraft(d => ({ ...d, [key]: n }))} />
              <button className="btn primary" style={{ height: 60, width: '100%' }} onClick={() => done(k, draft[key] ?? s.target)}><Check size={20} strokeWidth={1.5} /> Complete set</button></>)}
          </div>);
        })}
        {cs === -1 && <p className="muted">All sets recorded. Tap a set to correct it.</p>}
      </div>)}
      {msg && <p role="status" className="muted" style={{ fontSize: 13 }}>{msg}</p>}
      <details><summary className="muted" style={{ cursor: 'pointer' }}>Note for this exercise{e.note ? ' · added' : ''}</summary>
        <textarea className="input" style={{ marginTop: 8 }} maxLength={500} aria-label="Exercise note" value={e.note} onChange={ev => apply(x => setExNote(x, a.cur, ev.target.value))} /></details>
    </section>
    <div className="row sec">
      <button className="btn" style={{ height: 52 }} aria-label="Previous exercise" disabled={a.cur === 0} onClick={() => apply(x => goTo(x, a.cur - 1))}><ChevronLeft size={20} strokeWidth={1.5} /></button>
      <button className="btn grow" style={{ height: 52 }} onClick={() => setSheet('list')}><List size={18} strokeWidth={1.5} /> All exercises</button>
      <button className="btn" style={{ height: 52 }} aria-label="Next exercise" disabled={a.cur === a.exercises.length - 1} onClick={() => apply(x => goTo(x, a.cur + 1))}><ChevronRight size={20} strokeWidth={1.5} /></button></div>
    <div className="row" style={{ marginTop: 12 }}>
      <button className="btn grow" onClick={() => apply(x => skipExercise(x, a.cur, !e.skipped))}>{e.skipped ? 'Undo skip' : 'Skip exercise'}</button>
      <button className={'btn grow' + (allDone(a) ? ' primary' : '')} onClick={() => { setConfirm(null); setSheet('finish'); }}>Finish workout</button></div></>)}

    {edit && <div className="overlay" onClick={() => setEdit(null)}><div className="sheet stack" role="dialog" aria-label="Correct this set" onClick={ev => ev.stopPropagation()}>
      <div className="row"><h2 className="grow">{a.exercises[edit.ex].name} · set {edit.set + 1}</h2><button className="iconbtn" aria-label="Close" onClick={() => setEdit(null)}><X size={20} strokeWidth={1.5} /></button></div>
      <Value v={edit.v} step={a.exercises[edit.ex].type === 'hold_time' ? 5 : 1} unit={unitOf(a.exercises[edit.ex].type)} label="Actual" onChange={n => setEdit({ ...edit, v: n })} />
      <button className="btn primary" onClick={() => { apply(x => editSet(x, edit.ex, edit.set, edit.v)); setEdit(null); }}>Save correction</button>
      <button className="btn danger" onClick={() => { apply(x => undoSet(x, edit.ex, edit.set)); setEdit(null); }}>Mark set as not done</button></div></div>}

    {sheet === 'list' && <div className="overlay" onClick={() => setSheet(null)}><div className="sheet stack" role="dialog" aria-label="All exercises" onClick={ev => ev.stopPropagation()}>
      <div className="row"><h2 className="grow">All exercises</h2><button className="iconbtn" aria-label="Close" onClick={() => setSheet(null)}><X size={20} strokeWidth={1.5} /></button></div>
      {a.exercises.map((x, i) => (<button key={x.id} className="setrow listrow" onClick={() => { apply(y => goTo(y, i)); setSheet(null); }} aria-current={i === a.cur}>
        <div className="grow" style={{ textAlign: 'left' }}><b>{i + 1}. {x.name}</b>{x.section && <span className="muted" style={{ fontSize: 12 }}> · {x.section}</span>}<div className="muted" style={{ fontSize: 13 }}>{x.sets.filter(s => s.done).length} of {x.sets.length} sets</div></div>
        <span className="chip">{STATUS_LABEL[exStatus(x)]}</span></button>))}</div></div>}

    {sheet === 'finish' && <div className="overlay" onClick={() => setSheet(null)}><div className="sheet stack" role="dialog" aria-label="Finish or leave workout" onClick={ev => ev.stopPropagation()}>
      <div className="row"><h2 className="grow">{allDone(a) ? 'Finish workout?' : 'Finish with work left?'}</h2><button className="iconbtn" aria-label="Close" onClick={() => setSheet(null)}><X size={20} strokeWidth={1.5} /></button></div>
      <p className="muted">{t.exercisesDone} of {t.exercises} exercises · {t.setsDone} of {t.sets} sets · {fmtClock(elapsedMs(a, now))}</p>
      {!allDone(a) && <p className="muted" style={{ fontSize: 13 }}>Unfinished exercises are saved as incomplete and the workout is recorded as partially completed. What you did still counts toward your progress.</p>}
      <label htmlFor="sn">Session notes (optional)</label>
      <textarea id="sn" className="input" maxLength={1000} value={a.notes} onChange={ev => apply(x => ({ ...x, notes: ev.target.value }))} />
      <button className="btn primary" style={{ height: 56 }} onClick={() => onFinish(allDone(a) ? 'completed' : 'partial')}>{allDone(a) ? 'Finish workout' : 'Finish as partial'}</button>
      <button className="btn" onClick={() => setSheet(null)}>Keep training</button>
      <button className="btn" onClick={onHome}>Go to Home (workout keeps running)</button>
      {confirm === 'cancel' ? (<div className="card stack"><b>Cancel this workout?</b><p className="muted" style={{ fontSize: 13 }}>What you completed is kept and recorded as Cancelled. A cancelled workout can’t be resumed and doesn’t count as completed.</p>
        <button className="btn danger" onClick={() => onFinish('cancelled')}>Cancel workout</button><button className="btn" onClick={() => setConfirm(null)}>Back</button></div>)
        : confirm === 'discard' ? (<div className="card stack"><b>Discard this workout?</b><p className="muted" style={{ fontSize: 13 }}>Everything from this session is deleted and nothing is saved.</p>
        <button className="btn danger" onClick={onDiscard}>Discard workout</button><button className="btn" onClick={() => setConfirm(null)}>Back</button></div>)
        : (<div className="row"><button className="btn danger grow" onClick={() => setConfirm('cancel')}>Cancel workout</button><button className="btn danger grow" onClick={() => setConfirm('discard')}>Discard</button></div>)}
    </div></div>}
  </main>);
}
