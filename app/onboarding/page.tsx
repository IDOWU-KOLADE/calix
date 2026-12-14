'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Brand } from '@/components/Shell';
import DayComposer from '@/components/DayComposer';
import { DAY_NAMES } from '@/lib/routine';
import { DayDraft, dayProblem, fromDrafts, toDrafts, usable } from '@/lib/blocks';
import { useApp } from '@/components/AppProvider';
export default function Onboarding() {
  const router = useRouter();
  const { routine, saveRoutine, workouts } = useApp();
  const [saving, setSaving] = useState(false);
  const [first] = useState(() => !routine);                    // first time here: short introduction (skippable), then your workout blocks, then the weekly structure
  const introDone = () => { try { return localStorage.getItem('calix:intro-done') === '1'; } catch { return false; } };
  const [step, setStep] = useState(first && !introDone() ? 0 : 4);   // 0-2 introduction (shown once), 4 weekly structure
  const finishIntro = () => { try { localStorage.setItem('calix:intro-done', '1'); } catch {} setStep(4); };
  const ready = usable(workouts);                                    // only workouts that have exercises can be assigned
  const [drafts, setDrafts] = useState<DayDraft[]>(() => toDrafts(routine));
  const [showErrors, setShowErrors] = useState(false); const [err, setErr] = useState('');
  const set = (i: number, d: DayDraft) => { setDrafts(ds => ds.map((x, j) => j === i ? d : x)); setErr(''); };
  const problems = drafts.map(d => dayProblem(d, workouts)); const trainingDays = drafts.filter(d => !d.rest).length;
  const valid = problems.every(p => !p) && trainingDays > 0;
  async function save() {
    setShowErrors(true); if (!valid) { if (trainingDays === 0) setErr('Choose at least one training day.'); return; }
    setSaving(true); setErr(''); const res = await saveRoutine(fromDrafts(drafts, workouts));
    setSaving(false); router.push(first ? '/setup' : '/');
    void res;
  }
  if (step < 4) {
    const slides = [
      { t: 'Your training, your rules', b: 'CALIX does not tell you what to train. You build your own routine, exercises and targets, and CALIX keeps the structure, the timers and the records.' },
      { t: 'Physique and Skill, side by side', b: 'Strength work and skill work (handstand, planche, front lever…) run as two separate tracks with their own schedules and records. Finishing one never counts as finishing the other.' },
      { t: 'Honest numbers, saved safely', b: 'Everything you see comes from what you actually logged. No streak tricks. Workouts are saved on your device first and sync to your account, so a bad connection never loses one.' }];
    const sl = slides[step];
    return (<main className="shell" style={{ paddingBottom: 32 }}>
      <Brand />
      <div className="sec card stack" style={{ marginTop: 32 }}>
        <div className="dots" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map(i => <i key={i} className={i === step ? 'on' : ''} />)}</div>
        <h1>{sl.t}</h1><p className="muted">{sl.b}</p>
      </div>
      <button className="btn primary" style={{ marginTop: 20 }} onClick={() => (step === 2 ? finishIntro() : setStep(step + 1))}>{step === 2 ? 'Set up my week' : 'Next'}</button>
      <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
        <button className="link" disabled={step === 0} style={{ visibility: step === 0 ? 'hidden' : 'visible' }} onClick={() => setStep(step - 1)}>Back</button>
        <button className="link" onClick={() => finishIntro()}>Skip introduction</button></div>
    </main>);
  }
  return (<main className="shell" style={{ paddingBottom: 32 }}>
    <Brand />
    <h1 style={{ marginTop: 24 }}>Set your weekly structure</h1>
    <p className="muted" style={{ marginTop: 4 }}>Choose a saved workout for each day, or mark Rest. Type <b>+</b> to combine blocks in one session. This repeats every week until you change it, and a change applies to today’s unstarted workout straight away. Finished and running workouts are never changed.</p>
    {ready.length === 0 && first ? (<div className="card stack sec"><h2>Create your workouts first</h2>
      <p className="muted">Before you can plan your week, create each workout (for example LEG A or PUSH B) and add its exercises under Manage workouts. Then come back here and pick them for each day.</p>
      <Link className="btn primary" href="/workouts">Open Manage workouts</Link>
      {workouts.length > 0 && <p className="muted" style={{ fontSize: 13 }}>You have {workouts.length} workout{workouts.length > 1 ? 's' : ''} with no exercises yet. Open one and add its exercises.</p>}</div>) : (
    <div className="stack" style={{ marginTop: 20, gap: 20 }}>
      {drafts.map((d, i) => <DayComposer key={i} label={DAY_NAMES[i]} draft={d} onChange={x => set(i, x)} workouts={workouts} showError={showErrors} />)}
    </div>)}
    {ready.length > 0 && ready.length < workouts.length && <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>Workouts without exercises are not offered here. Add their exercises under <Link className="link" href="/workouts">Manage workouts</Link> first.</p>}
    {err && <p role="alert" className="err" style={{ marginTop: 12 }}>{err}</p>}
    <button className="btn primary" style={{ marginTop: 24 }} disabled={saving || (ready.length === 0 && first)} onClick={save}>{saving ? 'Saving…' : 'Save weekly structure'}</button>
    {!first && <Link className="link" style={{ display: 'inline-block', marginTop: 12 }} href="/">Cancel</Link>}
  </main>);
}
