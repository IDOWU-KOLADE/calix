'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Dumbbell, Minus, Layers } from 'lucide-react';
import Shell, { Brand } from '@/components/Shell';
import { todayIndex, DAY_NAMES } from '@/lib/routine';
import { useApp } from '@/components/AppProvider';
export default function HomePage() {
  const router = useRouter();
  const { routine } = useApp();
  useEffect(() => { if (!routine) router.replace('/onboarding'); }, [routine, router]);
  if (!routine) return null;
  const now = new Date(), ti = todayIndex(now), today = routine[ti];
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  let next: { day: string; name: string } | null = null;
  for (let i = 1; i <= 7 && !next; i++) {
    const d = routine[(ti + i) % 7];
    if (d.kind === 'workout') next = { day: DAY_NAMES[(ti + i) % 7], name: d.name };
  }
  return (<Shell>
    <Brand />
    <div className="sec"><h1>{greeting}.</h1>
      <p className="muted">{now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
    <div className="sec stack">
      <section className="card physique">
        <span className="chip">Physique training</span>
        {today.kind === 'workout' ? (<>
          <h2 style={{ marginTop: 10 }}>{today.name}</h2>
          <p className="muted" style={{ marginTop: 4 }}>No exercises added yet.</p>
          <span className="chip warn" style={{ marginTop: 10 }}>Setup required</span>
          <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>The workout builder arrives in Phase 3.</p>
        </>) : (<>
          <h2 style={{ marginTop: 10 }}>Rest day</h2>
          <p className="muted" style={{ marginTop: 4 }}>{next ? `Next session: ${next.day}, ${next.name}.` : 'No training days set.'}</p>
        </>)}
      </section>
      <section className="card skill">
        <span className="chip"><Layers size={12} style={{ verticalAlign: -1 }} /> Skill training</span>
        <h2 style={{ marginTop: 10 }}>No skills yet</h2>
        <p className="muted" style={{ marginTop: 4 }}>Skill training is independent of your physique routine and arrives in Phase 5.</p>
      </section>
    </div>
    <div className="sec"><h2 style={{ marginBottom: 8 }}>This week</h2>
      <div className="week">
        {routine.map((d, i) => (
          <div key={i} className={'day' + (i === ti ? ' today' : '')} aria-current={i === ti ? 'date' : undefined}>
            <span>{DAY_NAMES[i].slice(0, 3)}</span>
            <span className="dot">{d.kind === 'workout' ? <Dumbbell size={16} strokeWidth={1.5} /> : <Minus size={16} strokeWidth={1.5} />}</span>
          </div>))}
      </div></div>
    <div className="sec card"><h2>Progress</h2>
      <p className="muted" style={{ marginTop: 4 }}>Complete your first workout to see progress here.</p></div>
  </Shell>);
}
