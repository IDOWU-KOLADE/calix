'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Ban, Check, Dumbbell, Layers, Minus, Play, X } from 'lucide-react';
import { Workout, totalSets, unitOf } from '@/lib/workouts';
import { blockName, compositionName, idsParam } from '@/lib/blocks';
import Shell, { Brand } from '@/components/Shell';
import Avatar from '@/components/Avatar';
import { todayIndex, DAY_NAMES } from '@/lib/routine';
import { useApp } from '@/components/AppProvider';
import { useSkills } from '@/components/SkillsProvider';
import { useSchedule } from '@/components/ScheduleProvider';
import { currentStage, templateExercises } from '@/lib/skills';
import { supabase } from '@/lib/supabase';
import { Active, addDays, clearActive, clearActiveCloud, fetchActive, isoDate, readActive, readOutbox, totals, weekStart, writeActive } from '@/lib/session';

export default function HomePage() {
  const router = useRouter();
  const { uid, routine, workouts, week, snapshot, avatarUrl, avatarLoading, displayName } = useApp();
  const { data: sk, week: skWeek } = useSkills();
  const { eff } = useSchedule();       // this week as it really is, including one-time moves (null until known: then the weekly routine is used)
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
  const plan = routine[ti], ts = week[todayIso], pe = eff.physique?.find(x => x.date === todayIso);
  const finished = ts && ['completed', 'partial', 'cancelled'].includes(ts.status);
  // TODAY'S WORKOUT. A finished day keeps exactly what was recorded (editing the weekly structure never turns it back into an open session).
  // An unstarted day always follows the CURRENT assignment (effective schedule first, then the weekly structure): never a stale saved copy.
  const rowIds = ts ? (ts.blocks?.length ? ts.blocks : ts.workoutId ? [ts.workoutId] : []) : [];
  const effIds = pe && pe.kind !== 'rest' ? (pe.blocks?.length ? pe.blocks : pe.ref ? [pe.ref] : []) : [];
  const planIds = plan.kind === 'workout' ? plan.blocks ?? [] : [];
  const ids = finished ? rowIds : pe ? effIds : planIds.length ? planIds : rowIds;
  const todayRaw = pe ? (pe.kind === 'rest' ? null : pe.name) : ts?.name ?? (plan.kind === 'workout' ? plan.name : null);     // a moved session shows on its new day
  const tBlocks = ids.map(id => workouts.find(w => w.id === id)).filter((w): w is Workout => !!w);
  const todayName = todayRaw ? (finished ? blockName(ts!.name) : tBlocks.length ? compositionName(ids, workouts) : blockName(todayRaw)) : null;
  const tEx = tBlocks.flatMap(w => w.exercises), tSets = tBlocks.reduce((n, w) => n + totalSets(w), 0), missing = ids.length > tBlocks.length;
  const startHref = `/train?w=${idsParam(ids)}`;
  let next: { day: string; name: string } | null = null;
  for (let i = 1; i <= 7 && !next; i++) { const d = routine[(ti + i) % 7], sl = eff.physique?.find(x => x.date === isoDate(addDays(now, i))), nm = sl ? (sl.kind === 'rest' ? null : sl.name) : d.kind === 'workout' ? d.name : null; if (nm) next = { day: DAY_NAMES[(ti + i) % 7], name: nm }; }
  const planned = eff.physique ? eff.physique.filter(x => x.kind !== 'rest').length : routine.filter(d => d.kind === 'workout').length;
  // Skill training is completely separate from physique: its own schedule rows, its own statuses.
  const sRow = skWeek[todayIso], ke = eff.skill?.find(x => x.date === todayIso);
  const sRef = ke ? (ke.kind === 'rest' ? null : sRow?.templateId ?? ke.ref) : sRow?.templateId ?? (sRow ? null : sk.plan[ti]);
  const sTpl = sk.templates.find(t => t.id === sRef);
  const sEx = sTpl ? templateExercises(sk, sTpl) : [], sFinished = sRow && ['completed', 'partial', 'cancelled'].includes(sRow.status);
  const sName = sRow?.name ?? sTpl?.name ?? null, hasSkills = sk.skills.length > 0 || sk.templates.length > 0;
  let sNext: { day: string; name: string } | null = null;
  for (let i = 1; i <= 7 && !sNext; i++) { const sl = eff.skill?.find(x => x.date === isoDate(addDays(now, i))), t = sk.templates.find(x => x.id === (sl ? (sl.kind === 'rest' ? null : sl.ref) : sk.plan[(ti + i) % 7])); if (t) sNext = { day: DAY_NAMES[(ti + i) % 7], name: t.name }; }
  async function discardActive() { clearActive(uid); if (supabase) await clearActiveCloud(supabase).catch(() => {}); setResume(null); setConfirmDiscard(false); }
  return (<Shell>
    <div className="homehead"><Brand /><Link href="/profile" aria-label="Open your profile"><Avatar url={avatarUrl} loading={avatarLoading} size={44} /></Link></div>
    <div className="sec"><h1>{greeting}{displayName ? `, ${displayName}` : ''}.</h1>
      <p className="muted">{now.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
    {resume && <section className="card sec stack" style={{ borderColor: 'var(--accent-text)' }}>
      <h2>Unfinished workout</h2>
      <p className="muted">{resume.system === 'skill' ? 'Skill session: ' : ''}{resume.name} · started {new Date(resume.startedAt).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })} · {totals(resume).setsDone} of {totals(resume).sets} sets done</p>
      {!confirmDiscard ? (<div className="row"><Link className="btn primary grow" href="/train"><Play size={18} strokeWidth={1.5} /> Resume workout</Link><button className="btn grow" onClick={() => setConfirmDiscard(true)}>Discard</button></div>)
        : (<><p className="muted" style={{ fontSize: 13 }}>Discarding deletes this session and nothing is saved.</p><button className="btn danger" onClick={discardActive}>Discard workout</button><button className="btn" onClick={() => setConfirmDiscard(false)}>Keep it</button></>)}
    </section>}
    <div className="sec stack">
      <section className="card physique">
        <span className="chip">Physique training</span>
        {todayName ? (() => { const n = tEx.length; return (<>
          <h2 style={{ marginTop: 10 }}>{todayName}</h2>
          {!missing && tBlocks.length > 0 && n > 0 ? (<>
            <p className="muted" style={{ marginTop: 4 }}>{n} {n === 1 ? 'exercise' : 'exercises'} · {tSets} sets planned{tBlocks.length > 1 ? ` · ${tBlocks.length} blocks` : ''}</p>
            <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>{tEx.slice(0, 3).map(e => e.name).join(', ')}{n > 3 ? '…' : ''}</p>
            {finished && <span className={'chip' + (ts!.status === 'completed' ? '' : ' warn')} style={{ marginTop: 10 }}>{ts!.status === 'completed' ? 'Completed today' : ts!.status === 'partial' ? 'Partly completed today' : 'Cancelled today'}</span>}
            {ts?.status === 'completed'
              ? <Link className="btn" style={{ marginTop: 12, width: '100%' }} href={startHref}>Train again</Link>
              : <Link className="btn primary" style={{ marginTop: 12 }} href={`${startHref}&date=${todayIso}`}><Play size={18} strokeWidth={1.5} /> {finished ? 'Start again' : 'Start workout'}</Link>}
            {tBlocks.length === 1 ? <Link className="link" style={{ display: 'inline-block', marginTop: 8 }} href={`/workout?id=${tBlocks[0].id}`}>Edit workout</Link>
              : <Link className="link" style={{ display: 'inline-block', marginTop: 8 }} href="/workouts">Edit workouts</Link>}</>) : missing ? (<>
            <p className="muted" style={{ marginTop: 4 }}>A workout block assigned to today no longer exists.</p>
            <span className="chip warn" style={{ marginTop: 10 }}>Check your weekly structure</span>
            <Link className="btn primary" style={{ marginTop: 12 }} href="/onboarding">Edit weekly structure</Link></>) : (<>
            <p className="muted" style={{ marginTop: 4 }}>No exercises added yet.</p>
            <span className="chip warn" style={{ marginTop: 10 }}>Setup required</span>
            <div className="stack" style={{ marginTop: 12 }}>{tBlocks.filter(w => w.exercises.length === 0).map(w => <Link key={w.id} className="btn primary" href={`/workout?id=${w.id}`}>Add exercises to {blockName(w.name)}</Link>)}</div></>)}
        </>); })() : (<>
          <h2 style={{ marginTop: 10 }}>Rest day</h2>
          <p className="muted" style={{ marginTop: 4 }}>{next ? `Next session: ${next.day}, ${next.name}.` : 'No training days set.'}</p>
          {workouts.length > 0 && <Link className="btn" style={{ marginTop: 12, width: '100%' }} href="/workouts">Train anyway</Link>}
        </>)}
      </section>
      <section className="card skill">
        <span className="chip"><Layers size={12} style={{ verticalAlign: -1 }} /> Skill training</span>
        {!hasSkills ? (<>
          <h2 style={{ marginTop: 10 }}>No skills yet</h2>
          <p className="muted" style={{ marginTop: 4 }}>Add a skill like Handstand or Planche with your own stages and drills. It stays separate from your physique routine.</p>
          <Link className="btn" style={{ marginTop: 12, width: '100%' }} href="/skills">Set up skills</Link></>)
        : sName ? (<>
          <h2 style={{ marginTop: 10 }}>{sName}</h2>
          {sTpl && sEx.length > 0 ? (<>
            <p className="muted" style={{ marginTop: 4 }}>{sEx.length} {sEx.length === 1 ? 'drill' : 'drills'}</p>
            <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>{sEx.slice(0, 3).map(e => e.name).join(', ')}{sEx.length > 3 ? '…' : ''}</p>
            {sFinished && <span className={'chip' + (sRow!.status === 'completed' ? '' : ' warn')} style={{ marginTop: 10 }}>{sRow!.status === 'completed' ? 'Completed today' : sRow!.status === 'partial' ? 'Partly completed today' : 'Cancelled today'}</span>}
            {sRow?.status === 'completed'
              ? <Link className="btn" style={{ marginTop: 12, width: '100%' }} href={`/train?s=${sTpl.id}`}>Train again</Link>
              : <Link className="btn primary" style={{ marginTop: 12 }} href={`/train?s=${sTpl.id}&date=${todayIso}`}><Play size={18} strokeWidth={1.5} /> {sFinished ? 'Start again' : 'Start session'}</Link>}</>) : (<>
            <p className="muted" style={{ marginTop: 4 }}>No drills added yet.</p><span className="chip warn" style={{ marginTop: 10 }}>Setup required</span>
            <Link className="btn primary" style={{ marginTop: 12 }} href={sTpl ? `/skill-session?id=${sTpl.id}` : '/skills?tab=sessions'}>Set up session</Link></>)}</>)
        : (<>
          <h2 style={{ marginTop: 10 }}>No skill session today</h2>
          <p className="muted" style={{ marginTop: 4 }}>{sNext ? `Next skill session: ${sNext.day}, ${sNext.name}.` : sk.templates.length ? 'Nothing is on your skill schedule.' : 'Create a skill session to schedule it.'}</p>
          <div className="row" style={{ marginTop: 12 }}>{sk.templates.length > 0 && <Link className="btn grow" href="/skills?tab=sessions">Train anyway</Link>}<Link className="btn grow" href="/skills">Manage skills</Link></div></>)}
      </section>
    </div>
    <div className="sec"><h2 style={{ marginBottom: 8 }}>This week</h2>
      <div className="week">
        {routine.map((d, i) => {
          const iso = isoDate(addDays(ws, i)), st = week[iso]?.status, isToday = i === ti, past = i < ti;
          const pe2 = eff.physique?.[i], planned = pe2 ? pe2.kind !== 'rest' : d.kind === 'workout';
          const cls = st === 'completed' ? ' ok' : st === 'partial' ? ' partial' : st === 'cancelled' ? ' cancel' : st === 'skipped' ? ' skip' : '';
          const label = st ? { completed: 'completed', partial: 'partly completed', cancelled: 'cancelled', skipped: 'skipped', scheduled: 'planned', in_progress: 'in progress' }[st] : planned ? (past ? 'no record' : 'planned') : 'rest day';
          const sr = skWeek[iso], ske = eff.skill?.[i], sPlanned = ske ? ske.kind !== 'rest' : !!sk.templates.find(t => t.id === sk.plan[i]) || !!sr;
          const sCls = sr?.status === 'completed' ? ' ok' : sr?.status === 'partial' ? ' partial' : sr?.status === 'cancelled' ? ' cancel' : sr?.status === 'skipped' ? ' skip' : '';
          const sLabel = sr ? { completed: 'completed', partial: 'partly completed', cancelled: 'cancelled', skipped: 'skipped', scheduled: 'planned', in_progress: 'in progress' }[sr.status] : sPlanned ? 'planned' : '';
          return (<div key={i} className={'day' + (isToday ? ' today' : '')} aria-current={isToday ? 'date' : undefined} aria-label={`${DAY_NAMES[i]}: physique ${label}${sPlanned ? `, skill ${sLabel}` : ''}`}>
            <span>{DAY_NAMES[i].slice(0, 3)}</span>
            <span className={'dot' + cls}>{st === 'completed' || st === 'partial' ? <Check size={16} strokeWidth={2} /> : st === 'cancelled' ? <X size={16} strokeWidth={1.5} /> : st === 'skipped' ? <Ban size={16} strokeWidth={1.5} />
              : planned && !(past && !st) ? <Dumbbell size={16} strokeWidth={1.5} /> : <Minus size={16} strokeWidth={1.5} />}</span>
            <span className={'sdot' + (sPlanned ? ' on' : '') + sCls} aria-hidden="true" />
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
