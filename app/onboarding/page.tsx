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
  const [rows, setRows] = useState<Row[]>(() => routine
    ? routine.map(d => d.kind === 'rest' ? { name: '', rest: true } : { name: d.name, rest: false })
    : Array.from({ length: 7 }, () => ({ name: '', rest: false })));
  const set = (i: number, p: Partial<Row>) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...p } : r));
  const complete = rows.every(r => r.rest || r.name.trim());
  const trainingDays = rows.filter(r => !r.rest).length;
  const valid = complete && trainingDays > 0;
  async function save() {
    const r: WeeklyRoutine = rows.map(x => x.rest ? { kind: 'rest' } : { kind: 'workout', name: x.name.trim() });
    setSaving(true); await saveRoutine(r); router.push('/');   // saved on this device immediately; syncs in the background if offline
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
