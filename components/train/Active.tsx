'use client';
import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, List, Minus, Pause, Pencil, Play, Plus, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { Active, Prior, Rests, SessionStatus, addRest, allDone, completeSet, editSet, elapsedMs, endRest, exStatus, firstOpenSet, fmtClock, goTo, holdMs, pauseRest, pauseSession,
  quickToggle, restLeft, resumeRest, resumeSession, setExNote, skipExercise, startHold, totals, undoSet } from '@/lib/session';
import { MType } from '@/lib/workouts';
import { AlertPrefs, DEFAULT_PREFS, readAlertPrefs, unlockAudio, writeAlertPrefs } from '@/lib/alerts';
import { priorText } from './Prepare';
import { WORDS, targetParts, unitLabel, withUnit } from './words';

type Apply = (f: (a: Active) => Active) => void;
const STATUS_LABEL = { completed: 'Done', partial: 'In progress', skipped: 'Skipped', pending: 'To do' } as const;

// The number you ARE RECORDING (not the target): big −/+ buttons, a big number, and the unit written out underneath.
function Value({ v, step, type, onChange, label }: { v: number; step: number; type: MType; onChange: (n: number) => void; label: string }) {
  return (<div className="a-step">
    <button className="a-pm" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(0, +(v - step).toFixed(2)))}><Minus size={28} strokeWidth={2} /></button>
    <div className="a-val"><input className="a-num num" aria-label={label} inputMode="decimal" value={Number.isFinite(v) ? v : ''} onChange={e => onChange(Math.max(0, Number(e.target.value.replace(',', '.') || 0)))} />
      <span className="a-unit">{unitLabel(v, type)}</span></div>
    <button className="a-pm" aria-label={`Increase ${label}`} onClick={() => onChange(+(v + step).toFixed(2))}><Plus size={28} strokeWidth={2} /></button></div>);
}

// TRAIN: the active workout screen. For each set it shows YOUR TARGET, then asks what you ACTUALLY did, then one big button.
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
  const step = e.type === 'hold_time' ? 5 : 1, W = WORDS[e.type], cs = firstOpenSet(e), last = a.cur === a.exercises.length - 1;
  const toggleSound = () => { const cur = readAlertPrefs(), p = { ...cur, sound: !cur.sound, vibrate: !cur.sound }; setPrefs(p); writeAlertPrefs(p); unlockAudio(); };
  const dk = (k: number) => `${a.cur}-${k}`;
  const done = (k: number, v: number | null) => { unlockAudio(); setMsg(''); apply(x => completeSet(x, a.cur, k, v, defaults, Date.now())); };
  const h = a.hold, holdHere = h && h.ex === a.cur ? h : null;
  const pr = priorText(e, prior);
  const restSecs = a.rest ? Math.ceil(restLeft(a.rest, now) / 1000) * 1000 : 0;

  return (<main className={'shell train' + (a.rest ? ' resting' : '')}>
    <div className="tbar">
      <button className="tbtn" aria-label="Finish or leave workout" onClick={() => { setConfirm(null); setSheet('finish'); }}><Flag size={22} strokeWidth={1.75} /><span>Finish</span></button>
      <div className="grow" style={{ textAlign: 'center' }}><div className="muted" style={{ fontSize: 13, wordBreak: 'break-word' }}>{a.name}{paused ? ' · paused' : ''}</div>
        <div className="clock" role="timer" aria-label="Session time">{fmtClock(elapsedMs(a, now))}</div></div>
      <button className="tbtn" aria-label={paused ? 'Resume workout' : 'Pause workout'} onClick={() => apply(x => (paused ? resumeSession(x, Date.now()) : pauseSession(x, Date.now())))}>{paused ? <Play size={22} strokeWidth={1.75} /> : <Pause size={22} strokeWidth={1.75} />}<span>{paused ? 'Resume' : 'Pause'}</span></button>
      <button className="tbtn" aria-label={prefs.sound ? 'Turn alerts off' : 'Turn alerts on'} onClick={toggleSound}>{prefs.sound ? <Volume2 size={22} strokeWidth={1.75} /> : <VolumeX size={22} strokeWidth={1.75} />}<span>{prefs.sound ? 'Sound' : 'Muted'}</span></button>
    </div>
    <p className="a-progress">Exercise {a.cur + 1} of {a.exercises.length} · {t.setsDone} of {t.sets} sets done</p>

    {a.rest && <section className="card rest a-rest" aria-live="polite">
      <div className="row"><span className="a-cap lime grow">{a.rest.kind === 'exercise' ? 'Rest between exercises' : 'Rest'}{a.rest.endsAt === null ? ' · paused' : ''}</span>
        <div className="clock lime" role="timer" aria-label="Rest time left" style={{ fontSize: 40 }}>{fmtClock(restSecs)}</div></div>
      <p className="a-sub" style={{ marginTop: 2 }}>{a.rest.label}</p>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn grow a-rb" disabled={paused} onClick={() => apply(x => (a.rest!.endsAt === null ? resumeRest(x, Date.now()) : pauseRest(x, Date.now())))}>{a.rest.endsAt === null ? <Play size={18} strokeWidth={1.75} /> : <Pause size={18} strokeWidth={1.75} />}{a.rest.endsAt === null ? 'Resume' : 'Pause'}</button>
        <button className="btn grow a-rb" onClick={() => apply(x => addRest(x, 15, Date.now()))}><Plus size={18} strokeWidth={1.75} /> 15 s</button>
        <button className="btn grow a-rb" onClick={() => apply(endRest)}><SkipForward size={18} strokeWidth={1.75} /> Skip</button></div></section>}

    {paused ? <section className="card sec stack"><h2>Workout paused</h2><p className="muted">The session timer is stopped. Nothing else changes until you resume.</p>
      <button className="btn primary a-go" onClick={() => apply(x => resumeSession(x, Date.now()))}><Play size={20} strokeWidth={1.75} /> Resume workout</button></section> : (<>
    <section className="card physique a-ex stack">
      <div className="row"><span className="grow">{e.section && <span className="chip">{e.section}</span>}</span><span className="chip">{STATUS_LABEL[exStatus(e)]}</span></div>
      <h1 style={{ wordBreak: 'break-word' }}>{e.name}</h1>
      {e.info && <p className="a-note">{e.info}</p>}
      {pr && <p className="a-sub">{pr}</p>}

      {a.mode === 'quick' ? (<>
        <div className="a-current"><div className="a-target"><span className="a-cap">Your target</span><span className={'a-tval num' + (targetParts(e.sets, e.type).main.length > 12 ? ' long' : '')}>{targetParts(e.sets, e.type).main}</span></div>
          <p className="a-sub" style={{ marginTop: -6 }}>{targetParts(e.sets, e.type).sets}</p>
          <p className="a-help" style={{ textAlign: 'left' }}>Quick mode: do all the sets, then mark the exercise complete. Your reps and times are not recorded.</p>
          <button className={'btn a-go ' + (exStatus(e) === 'completed' ? '' : 'primary')} aria-pressed={exStatus(e) === 'completed'}
            onClick={() => { unlockAudio(); apply(x => quickToggle(x, a.cur, exStatus(e) !== 'completed', defaults, Date.now())); }}>
            <Check size={22} strokeWidth={2} /> {exStatus(e) === 'completed' ? 'Completed. Tap to undo' : 'Mark exercise complete'}</button></div></>) : (
      <div className="stack" style={{ gap: 10 }}>
        {e.sets.map((s, k) => {
          const cur = k === cs && !e.skipped; const key = dk(k);
          if (s.done) return (<div className="a-row done" key={k}><span className="a-tick"><Check size={18} strokeWidth={2.5} /></span>
            <div className="grow"><b>Set {k + 1}</b><div className="a-sub">Target {withUnit(s.target, e.type)}</div></div>
            <div className="a-did">{s.actual !== null && <span className="a-sub">You did</span>}<b className="num">{s.actual === null ? 'Done' : withUnit(s.actual, e.type)}</b></div>
            <button className="a-edit" aria-label={`Correct set ${k + 1}`} onClick={() => setEdit({ ex: a.cur, set: k, v: s.actual ?? s.target })}><Pencil size={18} strokeWidth={1.75} /></button></div>);
          if (!cur) return (<div className="a-row todo" key={k}><span className="a-tick off" /><div className="grow"><b>Set {k + 1}</b><span className="a-sub"> · Target {withUnit(s.target, e.type)}</span></div>{k === cs + 1 && !e.skipped && <span className="a-sub">Up next</span>}</div>);
          const isHold = e.type === 'hold_time', running = holdHere && holdHere.set === k, label = `Set ${k + 1} actual ${W.plural}`;
          return (<div className="a-current" key={k} role="group" aria-label={`Set ${k + 1} of ${e.sets.length}`}>
            <div className="a-sethead">SET {k + 1} OF {e.sets.length}</div>
            <div className="a-target"><span className="a-cap">Your target</span><span className="a-tval num">{withUnit(s.target, e.type)}</span></div>
            {isHold && !manual[key] ? (running ? (<div className="a-actual">
              <span className="a-cap lime">Hold time so far</span>
              <div className="clock lime" role="timer" aria-label="Hold time" style={{ textAlign: 'center', fontSize: 64 }}>{fmtClock(holdMs(holdHere!, now))}</div>
              <p className="a-help">{holdHere!.alerted ? 'Target reached. Keep going as long as you like.' : `Hold until you reach your target of ${s.target} seconds, or stop sooner.`}</p>
              <button className="btn primary a-go" onClick={() => { const secs = Math.max(1, Math.round(holdMs(holdHere!, Date.now()) / 1000)); setMsg(`Recorded ${secs} seconds for set ${k + 1}. Tap the pencil to correct it.`); done(k, secs); }}>Finish hold</button></div>) : (<div className="a-actual">
              <p className="a-help" style={{ textAlign: 'left' }}>Start the stopwatch, put the phone down, and tap Finish hold when you stop. Your time is recorded as what you actually did.</p>
              <button className="btn primary a-go" disabled={!!h} onClick={() => { unlockAudio(); setMsg(''); apply(x => startHold(x, a.cur, k, Date.now())); }}><Play size={20} strokeWidth={1.75} /> Start hold</button>
              <button className="link a-lnk" onClick={() => setManual(m => ({ ...m, [key]: true }))}>Enter the time manually instead</button></div>)) : (<div className="a-actual">
              <span className="a-cap lime">{W.ask}</span>
              <Value v={draft[key] ?? s.target} step={step} type={e.type} label={label} onChange={n => setDraft(d => ({ ...d, [key]: n }))} />
              <p className="a-help">Starts at your target. Change it if you did more or less.</p>
              <button className="btn primary a-go" onClick={() => done(k, draft[key] ?? s.target)}><Check size={22} strokeWidth={2} /> Complete set {k + 1}</button>
              {isHold && <button className="link a-lnk" onClick={() => setManual(m => ({ ...m, [key]: false }))}>Use the hold stopwatch instead</button>}</div>)}
          </div>);
        })}
        {cs === -1 && !e.skipped && (<div className="a-next"><p><b>All sets recorded.</b> <span className="a-sub">Tap a pencil to correct a set.</span></p>
          {!last ? <button className="btn primary a-go" onClick={() => apply(x => goTo(x, a.cur + 1))}>Next: {a.exercises[a.cur + 1].name} <ChevronRight size={22} strokeWidth={2} /></button>
            : <p className="a-sub">That was the last exercise. Tap Finish workout below.</p>}</div>)}
        {e.skipped && <p className="a-sub">This exercise is skipped. Tap Undo skip below if you want to train it.</p>}
      </div>)}
      {msg && <p role="status" className="a-sub">{msg}</p>}
      <details><summary className="a-sub" style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>Note for this exercise{e.note ? ' · added' : ''}</summary>
        <textarea className="input" style={{ marginTop: 8 }} maxLength={500} aria-label="Exercise note" value={e.note} onChange={ev => apply(x => setExNote(x, a.cur, ev.target.value))} /></details>
    </section>
    <div className="row a-nav">
      <button className="btn a-navb" aria-label="Previous exercise" disabled={a.cur === 0} onClick={() => apply(x => goTo(x, a.cur - 1))}><ChevronLeft size={20} strokeWidth={1.75} /> Previous</button>
      <button className="btn a-navb" aria-label="All exercises" onClick={() => setSheet('list')}><List size={20} strokeWidth={1.75} /> All</button>
      <button className="btn a-navb" aria-label="Next exercise" disabled={last} onClick={() => apply(x => goTo(x, a.cur + 1))}>Next <ChevronRight size={20} strokeWidth={1.75} /></button></div>
    <div className="row" style={{ marginTop: 10 }}>
      <button className="btn grow a-navb" onClick={() => apply(x => skipExercise(x, a.cur, !e.skipped))}>{e.skipped ? 'Undo skip' : 'Skip exercise'}</button>
      <button className={'btn grow a-navb' + (allDone(a) ? ' primary' : '')} onClick={() => { setConfirm(null); setSheet('finish'); }}>Finish workout</button></div></>)}

    {edit && <div className="overlay" onClick={() => setEdit(null)}><div className="sheet stack" role="dialog" aria-label="Correct this set" onClick={ev => ev.stopPropagation()}>
      <div className="row"><h2 className="grow">{a.exercises[edit.ex].name} · set {edit.set + 1}</h2><button className="iconbtn" aria-label="Close" onClick={() => setEdit(null)}><X size={20} strokeWidth={1.5} /></button></div>
      <div className="a-target"><span className="a-cap">Your target</span><span className="a-tval num">{withUnit(a.exercises[edit.ex].sets[edit.set].target, a.exercises[edit.ex].type)}</span></div>
      <span className="a-cap lime">What you actually did</span>
      <Value v={edit.v} step={a.exercises[edit.ex].type === 'hold_time' ? 5 : 1} type={a.exercises[edit.ex].type} label="Actual" onChange={n => setEdit({ ...edit, v: n })} />
      <button className="btn primary a-go" onClick={() => { apply(x => editSet(x, edit.ex, edit.set, edit.v)); setEdit(null); }}>Save correction</button>
      <button className="btn danger" onClick={() => { apply(x => undoSet(x, edit.ex, edit.set)); setEdit(null); }}>Mark set as not done</button></div></div>}

    {sheet === 'list' && <div className="overlay" onClick={() => setSheet(null)}><div className="sheet stack" role="dialog" aria-label="All exercises" onClick={ev => ev.stopPropagation()}>
      <div className="row"><h2 className="grow">All exercises</h2><button className="iconbtn" aria-label="Close" onClick={() => setSheet(null)}><X size={20} strokeWidth={1.5} /></button></div>
      {a.exercises.map((x, i) => (<button key={x.id} className="a-row a-listrow" onClick={() => { apply(y => goTo(y, i)); setSheet(null); }} aria-current={i === a.cur}>
        <div className="grow" style={{ textAlign: 'left' }}><b>{i + 1}. {x.name}</b>{x.section && <span className="a-sub"> · {x.section}</span>}<div className="a-sub">{x.sets.filter(s => s.done).length} of {x.sets.length} sets done</div></div>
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
