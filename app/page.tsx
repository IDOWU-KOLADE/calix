'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Ban, Check, Dumbbell, Layers, Minus, Play, X } from 'lucide-react';
import { findByName, totalSets, unitOf } from '@/lib/workouts';
import Shell, { Brand } from '@/components/Shell';
import Avatar from '@/components/Avatar';
import { todayIndex, DAY_NAMES } from '@/lib/routine';
import { useApp } from '@/components/AppProvider';
import { supabase } from '@/lib/supabase';
import { Active, addDays, clearActive, clearActiveCloud, fetchActive, isoDate, readActive, readOutbox, totals, weekStart, writeActive } from '@/lib/session';

export default function HomePage() {
  const router = useRouter();
  const { uid, routine, workouts, week, snapshot, avatarUrl, avatarLoading } = useApp();
  const [resume, setResume] = useState<Active | null>(null); const [confirmDiscard, setConfirmDiscard] = useState(false);
  useEffect(() => { if (!routine) router.replace('/onboarding'); }, [routine, router]);
  useEffect(() => {          // an unfinished workout: this device first, then (if none) the cloud copy so another device can resume
    if (!uid) return; const local = readActive(uid); if (local) { setResume(local); return; }
    if (!supabase) return; let dead = false;
    fetchActive(supabase).then(c => { if (dead || !c || readOutbox(uid).some(p => p.client_id === c.clientId)) return; writeActive(uid, c); setResume(c); }).catch(() => {});
    return () => { dead = true; };
  }, [uid]);
  if (!routine) return null;
  const now = new Date(), ti = todayIndex(now), todayIso = isoDate(now), ws = weekStart(now);
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const plan = routine[ti], ts = week[todayIso];
  const todayName = ts?.name ?? (plan.kind === 'workout' ? plan.name : null);        // a session already created for today keeps its own name
  const tw = todayName ? (ts?.workoutId ? workouts.find(w => w.id === ts.workoutId) : null) ?? findByName(workouts, todayName) : undefined;
  const finished = ts && ['completed', 'partial', 'cancelled'].includes(ts.status);
  let next: { day: string; name: string } | null = null;
  for (let i = 1; i <= 7 && !next; i++) { const d = routine[(ti + i) % 7]; if (d.kind === 'workout') next = { day: DAY_NAMES[(ti + i) % 7], name: d.name }; }
  const planned = routine.filter(d => d.kind === 'workout').length;
  async function discardActive() { clearActive(uid); if (supabase) await clearActiveCloud(supabase).catch(() => {}); setResume(null); setConfirmDiscard(false); }
  return (<Shell>
    <div className="homehead"><Brand /><Link href="/profile" aria-label="Open your profile"><Avatar url={avatarUrl} loading={avatarLoading} size={44} /></Link></div>
    <div className="sec"><h1>{greeting}.</h1>
      <p className="muted">{now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
    {resume && <section className="card sec stack" style={{ borderColor: 'var(--accent-text)' }}>
      <h2>Unfinished workout</h2>
      <p className="muted">{resume.name} · started {new Date(resume.startedAt).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })} · {totals(resume).setsDone} of {totals(resume).sets} sets done</p>
      {!confirmDiscard ? (<div className="row"><Link className="btn primary grow" href="/train"><Play size={18} strokeWidth={1.5} /> Resume workout</Link><button className="btn grow" onClick={() => setConfirmDiscard(true)}>Discard</button></div>)
        : (<><p className="muted" style={{ fontSize: 13 }}>Discarding deletes this session and nothing is saved.</p><button className="btn danger" onClick={discardActive}>Discard workout</button><button className="btn" onClick={() => setConfirmDiscard(false)}>Keep it</button></>)}
    </section>}
    <div className="sec stack">
      <section className="card physique">
        <span className="chip">Physique training</span>
        {todayName ? (() => { const n = tw?.exercises.length ?? 0; return (<>
          <h2 style={{ marginTop: 10 }}>{todayName}</h2>
          {tw && n > 0 ? (<>
            <p className="muted" style={{ marginTop: 4 }}>{n} {n === 1 ? 'exercise' : 'exercises'} · {totalSets(tw)} sets planned</p>
            <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>{tw.exercises.slice(0, 3).map(e => e.name).join(', ')}{n > 3 ? '…' : ''}</p>
            {finished && <span className={'chip' + (ts!.status === 'completed' ? '' : ' warn')} style={{ marginTop: 10 }}>{ts!.status === 'completed' ? 'Completed today' : ts!.status === 'partial' ? 'Partly completed today' : 'Cancelled today'}</span>}
            {ts?.status === 'completed'
              ? <Link className="btn" style={{ marginTop: 12, width: '100%' }} href={`/train?w=${tw.id}`}>Train again</Link>
              : <Link className="btn primary" style={{ marginTop: 12 }} href={`/train?w=${tw.id}&date=${todayIso}`}><Play size={18} strokeWidth={1.5} /> {finished ? 'Start again' : 'Start workout'}</Link>}
            <Link className="link" style={{ display: 'inline-block', marginTop: 8 }} href={`/workout?id=${tw.id}`}>Edit workout</Link></>) : (<>
            <p className="muted" style={{ marginTop: 4 }}>No exercises added yet.</p>
            <span className="chip warn" style={{ marginTop: 10 }}>Setup required</span>
            <Link className="btn primary" style={{ marginTop: 12 }} href={tw ? `/workout?id=${tw.id}` : '/workouts'}>Set up workout</Link></>)}
        </>); })() : (<>
          <h2 style={{ marginTop: 10 }}>Rest day</h2>
          <p className="muted" style={{ marginTop: 4 }}>{next ? `Next session: ${next.day}, ${next.name}.` : 'No training days set.'}</p>
          {workouts.length > 0 && <Link className="btn" style={{ marginTop: 12, width: '100%' }} href="/workouts">Train anyway</Link>}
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
        {routine.map((d, i) => {
          const iso = isoDate(addDays(ws, i)), st = week[iso]?.status, isToday = i === ti, past = i < ti;
          const cls = st === 'completed' ? ' ok' : st === 'partial' ? ' partial' : st === 'cancelled' ? ' cancel' : st === 'skipped' ? ' skip' : '';
          const label = st ? { completed: 'completed', partial: 'partly completed', cancelled: 'cancelled', skipped: 'skipped', scheduled: 'planned', in_progress: 'in progress' }[st] : d.kind === 'workout' ? (past ? 'no record' : 'planned') : 'rest day';
          return (<div key={i} className={'day' + (isToday ? ' today' : '')} aria-current={isToday ? 'date' : undefined} aria-label={`${DAY_NAMES[i]}: ${label}`}>
            <span>{DAY_NAMES[i].slice(0, 3)}</span>
            <span className={'dot' + cls}>{st === 'completed' || st === 'partial' ? <Check size={16} strokeWidth={2} /> : st === 'cancelled' ? <X size={16} strokeWidth={1.5} /> : st === 'skipped' ? <Ban size={16} strokeWidth={1.5} />
              : d.kind === 'workout' && !(past && !st) ? <Dumbbell size={16} strokeWidth={1.5} /> : <Minus size={16} strokeWidth={1.5} />}</span>
          </div>);
        })}
      </div></div>
    <div className="sec card"><h2>Progress</h2>
      {!snapshot || (snapshot.sessionsThisWeek === 0 && !snapshot.recentPR) ? <p className="muted" style={{ marginTop: 4 }}>Complete your first workout to see progress here.</p> : (
        <div className="row" style={{ marginTop: 8, alignItems: 'flex-start', gap: 20 }}>
          <div><div className="muted" style={{ fontSize: 13 }}>Sessions this week</div><div className="num big">{snapshot.sessionsThisWeek}</div><div className="muted" style={{ fontSize: 13 }}>of {planned} planned</div></div>
          {snapshot.recentPR && <div className="grow"><div className="muted" style={{ fontSize: 13 }}>Recent record</div><div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{snapshot.recentPR.name}</div>
            <div className="muted" style={{ fontSize: 13 }}>{snapshot.recentPR.value} {unitOf(snapshot.recentPR.type as any)} · {new Date(snapshot.recentPR.date + 'T00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' })}</div></div>}
        </div>)}</div>
  </Shell>);
}
