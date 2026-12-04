'use client';
import { BarChart } from '@/components/Chart';
import { fmtVal } from '@/components/history/shared';
import { Consistency, DatedRow, Sys, SessionRow, buildSubjects, change, combine, consistency, fmtDate, iso, periodRange, weeklyBars } from '@/lib/stats';
import type { Milestone, RecordRow } from '@/lib/tables';

const rateText = (c: Consistency) => (c.rate === null ? 'Not enough data yet' : `${c.rate}%`);
export default function Overview({ sessions, dated, records, milestones, go }: { sessions: SessionRow[]; dated: DatedRow[]; records: RecordRow[] | null; milestones: Milestone[] | null; go: (t: string) => void }) {
  const today = iso(new Date());
  if (!sessions.length && !dated.some(d => d.status !== 'scheduled')) return <div className="card stack"><p className="muted">Complete your first workout to see progress here. Everything on this page is built from your real saved sessions.</p></div>;
  const wk = periodRange('week', today), four = periodRange('four', today);
  const by = (sys: Sys, p: { from: string; to: string }) => consistency(dated.filter(d => d.system === sys), p.from, p.to, today);
  const wP = by('physique', wk), wS = by('skill', wk), f4 = combine(by('physique', four), by('skill', four));
  const subs = [...buildSubjects(sessions, 'physique'), ...buildSubjects(sessions, 'skill')].filter(s => change(s)).sort((a, b) => b.last.localeCompare(a.last)).slice(0, 4);
  const recent = (records ?? []).slice(0, 3), ms = (milestones ?? []).slice(0, 3);
  return (<div className="stack">
    <div className="card stack"><h2>This week</h2>
      <div className="stats3"><div><b className="num">{wP.completed}</b><span>physique completed</span></div><div><b className="num">{wS.completed}</b><span>skill completed</span></div><div><b className="num">{wP.upcoming + wS.upcoming}</b><span>still to come</span></div></div>
      {wP.planned + wS.planned > wP.completed + wS.completed && <p className="muted" style={{ fontSize: 13 }}>{wP.planned + wS.planned - wP.completed - wS.completed} planned session(s) this week so far were partly done, cancelled or skipped.</p>}</div>
    <div className="card stack"><h2>Consistency, last 4 weeks</h2>
      <p><b className="num" style={{ fontSize: 24 }}>{rateText(f4)}</b></p>
      <p className="muted" style={{ fontSize: 13 }}>{f4.completed} completed of {f4.planned} planned{f4.enough ? '' : `. A percentage shows once at least 3 sessions were planned`}. Rest days are not counted.</p>
      <button className="btn" onClick={() => go('consistency')}>See the breakdown</button></div>
    <div className="card stack"><h2>Training activity</h2><BarChart data={weeklyBars(dated, today, 8)} label="Completed over planned sessions per week, last 8 weeks, physique and skill together" />
      <p className="muted" style={{ fontSize: 12 }}>Filled bar = completed. Outline = planned. Last 8 weeks.</p></div>
    <div className="card stack"><h2>Recent performance changes</h2>
      {subs.length === 0 ? <p className="muted">Not enough data yet. This needs the same exercise recorded with numbers in at least two sessions.</p>
        : subs.map(s => { const c = change(s)!; return <div key={s.key} className="row" style={{ justifyContent: 'space-between', gap: 8 }}><span style={{ wordBreak: 'break-word' }}>{s.label}<span className="muted" style={{ fontSize: 12 }}> · {s.system === 'skill' ? 'Skill' : 'Physique'}</span></span><span className="num" style={{ whiteSpace: 'nowrap' }}>{fmtVal(s.type, c.from)} → {fmtVal(s.type, c.to)}</span></div>; })}
      <p className="muted" style={{ fontSize: 12 }}>Best single set of the last two sessions of the same exercise.</p></div>
    <div className="card stack"><h2>Recent personal records</h2>
      {records === null ? <p className="muted">Loading…</p> : recent.length === 0 ? <p className="muted">No records yet. A first performance is a baseline; a record appears when you beat it.</p>
        : recent.map(r => <div key={r.id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}><span style={{ wordBreak: 'break-word' }}>{r.subject}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{fmtVal(r.type, r.value)} · {fmtDate(r.date)}</span></div>)}
      <button className="btn" onClick={() => go('records')}>All records and milestones</button></div>
    <div className="card stack"><h2>Recent milestones</h2>
      {milestones === null ? <p className="muted">Loading…</p> : ms.length === 0 ? <p className="muted">No milestones yet. Add one yourself, or accept a suggestion from your real data.</p>
        : ms.map(m => <div key={m.id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}><span style={{ wordBreak: 'break-word' }}>{m.title}</span><span className="num muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(m.date)}</span></div>)}</div>
  </div>);
}
