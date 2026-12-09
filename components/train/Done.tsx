'use client';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Check, Trophy } from 'lucide-react';
import { PR, SessionPayload, fmtClock, summarize } from '@/lib/session';
import { unitOf } from '@/lib/workouts';
import { alertUser } from '@/lib/alerts';

const LABEL = { completed: 'Completed', partial: 'Partially completed', cancelled: 'Cancelled' } as const;
// COMPLETE: summary of what was just saved. Built from the saved record, so it is exact even when the workout is still waiting to sync.
export default function Done({ p, prs, sync, error }: { p: SessionPayload; prs: PR[]; sync: 'synced' | 'pending'; error?: string }) {
  const s = summarize(p);
  const played = useRef(false);
  useEffect(() => { if (p.status === 'completed' && !played.current) { played.current = true; alertUser('done'); } }, [p.status]);   // completion sound (Profile -> Audio can switch it off)
  return (<main className="shell">
    <div className="brand">CALI<i>X</i></div>
    <div className="sec"><span className="muted" style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>{p.system === 'skill' ? 'Skill training' : 'Physique training'}</span><span className={'chip' + (p.status === 'completed' ? '' : p.status === 'partial' ? ' warn' : '')}>{LABEL[p.status]}</span>
      <h1 style={{ marginTop: 8 }}>{p.name}</h1></div>
    <div className="sec card physique stack">
      <div className="row"><span className="muted grow">Exercises completed</span><b className="num">{s.exercisesDone} of {s.exercises}</b></div>
      <div className="row"><span className="muted grow">Sets completed</span><b className="num">{s.setsDone} of {s.sets}</b></div>
      <div className="row"><span className="muted grow">Duration</span><b className="num">{fmtClock(p.active_seconds * 1000)}</b></div>
      {p.notes && <p className="muted" style={{ fontSize: 13 }}>{p.notes}</p>}</div>
    {prs.length > 0 && <div className="sec card stack"><h2><Trophy size={16} strokeWidth={1.5} style={{ verticalAlign: -2 }} /> New personal {prs.length === 1 ? 'record' : 'records'}</h2>
      {prs.map(r => <p key={(r.skill ?? '') + r.name}><b>{r.skill ? `${r.skill} · ` : ''}{r.name}</b> · {r.value} {unitOf(r.type as any)} <span className="muted">(before: {r.previous})</span></p>)}</div>}
    {sync === 'pending' && !error && <p className="muted sec" role="status">Saved on this device. It will upload when you’re back online, and any records are checked then.</p>}
    {sync === 'synced' && <p className="muted sec" role="status"><Check size={14} style={{ verticalAlign: -2 }} /> Saved to your account.</p>}
    {error && <p className="err sec" role="alert">{error} Your workout is kept on this device.</p>}
    <Link className="btn primary sec" href="/">Back to Home</Link>
  </main>);
}
