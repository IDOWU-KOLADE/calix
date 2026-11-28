'use client';
import Link from 'next/link';
import { Play, Plus } from 'lucide-react';
import Shell from '@/components/Shell';
import { useApp } from '@/components/AppProvider';
import { DAY_NAMES } from '@/lib/routine';
import { totalSets } from '@/lib/workouts';
export default function Workouts() {
  const { workouts, routine } = useApp();
  return (<Shell>
    <h1>Workouts</h1><p className="muted" style={{ marginTop: 4 }}>Your recurring workouts. Assign them to days in your weekly structure.</p>
    <div className="sec stack">
      {workouts.length === 0 && <div className="card"><p className="muted">No workouts yet. Create one, or set your weekly structure to create them by name.</p></div>}
      {workouts.map(w => {
        const days = routine ? routine.map((d, i) => d.kind === 'workout' && d.name.toLowerCase() === w.name.toLowerCase() ? DAY_NAMES[i].slice(0, 3) : '').filter(Boolean) : [];
        return (<div key={w.id} className="card physique">
          <Link href={`/workout?id=${w.id}`} style={{ display: 'block' }}>
            <h2>{w.name}</h2>
            <p className="muted" style={{ fontSize: 13 }}>{w.exercises.length ? `${w.exercises.length} exercises · ${totalSets(w)} sets` : 'No exercises yet'}</p>
            <div className="chips" style={{ marginTop: 8 }}>{days.length ? days.map(d => <span key={d} className="chip">{d}</span>) : <span className="chip">Not scheduled</span>}
              {w.exercises.length === 0 && <span className="chip warn">Setup required</span>}</div></Link>
          {w.exercises.length > 0 && <Link className="btn" style={{ marginTop: 12, width: '100%' }} href={`/train?w=${w.id}`}><Play size={18} strokeWidth={1.5} /> Start now (doesn’t change your routine)</Link>}
        </div>);
      })}
      <Link className="btn" href="/workout?id=new"><Plus size={18} strokeWidth={1.5} /> New workout</Link></div>
  </Shell>);
}
