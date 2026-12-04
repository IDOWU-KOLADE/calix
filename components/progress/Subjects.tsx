'use client';
import { useMemo, useState } from 'react';
import { LineChart } from '@/components/Chart';
import { fmtVal } from '@/components/history/shared';
import { Subject, SessionRow, Sys, buildSubjects, fmtDate } from '@/lib/stats';
import type { Skill } from '@/lib/skills';
import type { Milestone, RecordRow } from '@/lib/tables';

// Physique and Skill progress. Only equivalent exercises are compared (same measurement type, same drill or same name). Nothing is estimated.
function SubjectCard({ s, records, openSession }: { s: Subject; records: RecordRow[]; openSession: (id: string) => void }) {
  const [open, setOpen] = useState(false); const color = s.system === 'skill' ? 'var(--skill)' : 'var(--accent-text)';
  const mine = records.filter(r => r.system === s.system && r.type === s.type && r.subject.toLowerCase() === s.label.toLowerCase());
  const rows = [...s.points].reverse().slice(0, 8);
  return (<div className={'card ' + (s.system === 'skill' ? 'skill' : 'physique')} style={{ padding: 12 }}>
    <button className="rowbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="grow" style={{ textAlign: 'left', wordBreak: 'break-word' }}><b>{s.drill}</b><span className="muted" style={{ fontSize: 12, display: 'block' }}>{s.sessions} session{s.sessions === 1 ? '' : 's'} · last {fmtDate(s.last)}</span></span>
      <span className="num" style={{ textAlign: 'right' }}>{s.best === null ? <span className="muted">no numbers</span> : <>{fmtVal(s.type, s.best)}<span className="muted" style={{ fontSize: 11, display: 'block' }}>best</span></>}</span></button>
    {open && <div className="stack" style={{ marginTop: 10 }}>
      {s.best === null ? <p className="muted">This exercise was completed in Quick mode, so no numbers were recorded. Nothing is estimated.</p> : <>
        <div className="stats3"><div><b className="num">{fmtVal(s.type, s.best)}</b><span>best set</span></div><div><b className="num">{fmtVal(s.type, s.latest!)}</b><span>latest</span></div><div><b className="num">{s.points.length}</b><span>sessions with numbers</span></div></div>
        <LineChart points={s.points.map(p => ({ date: p.date, value: p.best }))} color={color} label={`${s.label}: best single set per session over time`} />
        <p className="muted" style={{ fontSize: 12 }}>Best single set in each session. Never added up across sets.</p></>}
      {s.noNumbers > 0 && s.best !== null && <p className="muted" style={{ fontSize: 12 }}>{s.noNumbers} session{s.noNumbers === 1 ? ' was' : 's were'} done in Quick mode (no numbers), so {s.noNumbers === 1 ? 'it is' : 'they are'} not in the chart.</p>}
      {mine.length > 0 && <div className="stack" style={{ gap: 4 }}><b style={{ fontSize: 14 }}>Personal records</b>{mine.map(r => <div key={r.id} className="row muted" style={{ justifyContent: 'space-between', fontSize: 13 }}><span>{fmtDate(r.date)}{r.manual ? ' · manual' : ''}</span><span className="num">{fmtVal(r.type, r.value)}</span></div>)}</div>}
      {rows.length > 0 && <div className="stack" style={{ gap: 4 }}><b style={{ fontSize: 14 }}>Recent sessions</b>
        {rows.map(p => <button key={p.sessionId + p.date} className="rowbtn muted" style={{ fontSize: 13, gap: 8 }} onClick={() => openSession(p.sessionId)} aria-label={`Open the ${fmtDate(p.date)} session`}>
          <span style={{ width: 70, textAlign: 'left' }}>{fmtDate(p.date).slice(4)}</span><span className="num grow" style={{ textAlign: 'left', color: 'var(--text)' }}>{p.sets.map(v => (v === null ? '–' : Math.round(v * 100) / 100)).join(' · ')}</span><span>{p.done}/{p.total} sets</span></button>)}
        {rows.some(p => p.notes) && rows.filter(p => p.notes).slice(0, 3).map(p => <p key={'n' + p.sessionId} className="muted" style={{ fontSize: 12, wordBreak: 'break-word' }}>{fmtDate(p.date)}: {p.notes}</p>)}</div>}
    </div>}
  </div>);
}

export function Physique({ sessions, records, openSession }: { sessions: SessionRow[]; records: RecordRow[]; openSession: (id: string) => void }) {
  const subs = useMemo(() => buildSubjects(sessions, 'physique'), [sessions]);
  if (!subs.length) return <div className="card"><p className="muted">No physique sessions yet. Each exercise you train appears here with its best, latest and history.</p></div>;
  return <div className="stack"><p className="muted" style={{ fontSize: 13 }}>Only the same exercise with the same measurement type is compared.</p>{subs.map(s => <SubjectCard key={s.key} s={s} records={records} openSession={openSession} />)}</div>;
}

export function Skills({ sessions, skills, records, milestones, openSession }: { sessions: SessionRow[]; skills: Skill[]; records: RecordRow[]; milestones: Milestone[]; openSession: (id: string) => void }) {
  const subs = useMemo(() => buildSubjects(sessions, 'skill'), [sessions]);
  const used = new Set<string>();
  const cards = skills.filter(k => !k.archived || subs.some(s => (s.skill ?? '').toLowerCase() === k.name.toLowerCase())).map(k => {
    const mine = subs.filter(s => (s.skill ?? '').toLowerCase() === k.name.toLowerCase()); mine.forEach(s => used.add(s.key)); return { k, mine };
  });
  const earlier = subs.filter(s => !used.has(s.key));
  if (!cards.length && !earlier.length) return <div className="card"><p className="muted">No skills yet. Add a skill with its stages and drills on the Skills page, then train it.</p></div>;
  return (<div className="stack">
    <p className="muted" style={{ fontSize: 13 }}>You decide when you move to the next stage. CALIX never advances a stage and never says a skill is mastered.</p>
    {cards.map(({ k, mine }) => { const cur = k.stages.find(s => s.id === k.currentStageId), ms = milestones.filter(m => m.skillId === k.id);
      return (<div key={k.id} className="stack">
        <div className="card skill stack" style={{ padding: 12 }}><div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ wordBreak: 'break-word' }}>{k.name}</h2>{k.archived && <span className="chip">Archived</span>}</div>
          <p className="muted" style={{ fontSize: 13 }}>Current stage: <b style={{ color: 'var(--text)' }}>{cur?.name ?? 'not set'}</b></p>
          {k.stages.length > 0 && <div className="stack" style={{ gap: 4 }}>{k.stages.map(s => <div key={s.id} className="row muted" style={{ justifyContent: 'space-between', fontSize: 13 }}><span style={{ color: s.id === k.currentStageId ? 'var(--text)' : undefined }}>{s.name}{s.id === k.currentStageId ? ' (current)' : ''}</span><span className="num">{s.achievedOn ? `achieved ${fmtDate(s.achievedOn)}` : '—'}</span></div>)}</div>}
          {ms.length > 0 && <p className="muted" style={{ fontSize: 13 }}>Milestones: {ms.map(m => m.title).join(' · ')}</p>}
          {mine.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No sessions recorded for this skill yet.</p>}</div>
        {mine.map(s => <SubjectCard key={s.key} s={s} records={records} openSession={openSession} />)}</div>); })}
    {earlier.length > 0 && <div className="stack"><h2 className="muted" style={{ fontSize: 14 }}>Earlier skills and drills</h2><p className="muted" style={{ fontSize: 12 }}>Recorded under names that no longer match a current skill. Your history keeps the names as they were.</p>{earlier.map(s => <SubjectCard key={s.key} s={{ ...s, drill: s.label }} records={records} openSession={openSession} />)}</div>}
  </div>);
}
