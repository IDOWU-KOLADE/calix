'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '@/components/Shell';
import { DAY_NAMES, WeeklyRoutine } from '@/lib/routine';
import { useApp } from '@/components/AppProvider';
type Row = { name: string; rest: boolean };
export default function Onboarding() {
  const router = useRouter();
  const { routine, saveRoutine } = useApp();
  const [saving, setSaving] = useState(false);
  const [first] = useState(() => !routine);                    // first time here: short introduction (skippable) before the compulsory weekly structure
  const [step, setStep] = useState(first ? 0 : 3);
  const [rows, setRows] = useState<Row[]>(() => routine
    ? routine.map(d => d.kind === 'rest' ? { name: '', rest: true } : { name: d.name, rest: false })
    : Array.from({ length: 7 }, () => ({ name: '', rest: false })));
  const set = (i: number, p: Partial<Row>) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...p } : r));
  const complete = rows.every(r => r.rest || r.name.trim());
  const trainingDays = rows.filter(r => !r.rest).length;
  const valid = complete && trainingDays > 0;
  async function save() {
    const r: WeeklyRoutine = rows.map(x => x.rest ? { kind: 'rest' } : { kind: 'workout', name: x.name.trim() });
    setSaving(true); await saveRoutine(r); router.push(first ? '/setup' : '/');   // saved on this device immediately; syncs in the background if offline
  }
  if (step < 3) {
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
      <button className="btn primary" style={{ marginTop: 20 }} onClick={() => setStep(step + 1)}>{step === 2 ? 'Set up my week' : 'Next'}</button>
      <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
        <button className="link" disabled={step === 0} style={{ visibility: step === 0 ? 'hidden' : 'visible' }} onClick={() => setStep(step - 1)}>Back</button>
        <button className="link" onClick={() => setStep(3)}>Skip introduction</button></div>
    </main>);
  }
  return (<main className="shell" style={{ paddingBottom: 32 }}>
    <Brand />
    <h1 style={{ marginTop: 24 }}>Set your weekly structure</h1>
    <p className="muted" style={{ marginTop: 4 }}>Name a workout for each training day and mark the rest days. You add exercises later. This repeats every week until you change it.</p>
    <div className="stack" style={{ marginTop: 20 }}>
      {rows.map((r, i) => (<div className="field" key={i}>
        <label htmlFor={'d' + i}>{DAY_NAMES[i]}</label>
        <input id={'d' + i} value={r.name} disabled={r.rest} placeholder="e.g. Push" maxLength={40}
          onChange={e => set(i, { name: e.target.value })} />
        <button type="button" aria-pressed={r.rest} onClick={() => set(i, { rest: !r.rest })}>Rest</button>
      </div>))}
    </div>
    {complete && trainingDays === 0 && <p className="muted" style={{ marginTop: 12 }}>Choose at least one training day.</p>}
    <button className="btn primary" style={{ marginTop: 24 }} disabled={!valid || saving} onClick={save}>{saving ? 'Saving…' : 'Save weekly structure'}</button>
  </main>);
}
