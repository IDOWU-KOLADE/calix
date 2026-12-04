'use client';
import { useState } from 'react';
import { BarChart } from '@/components/Chart';
import { Consistency as C, DatedRow, Period, SessionRow, Sys, combine, consistency, extraSessions, iso, periodRange, weeklyBars } from '@/lib/stats';

function Card({ title, c, extra, color, bars, label }: { title: string; c: C; extra: number; color?: string; bars?: { label: string; planned: number; completed: number }[]; label: string }) {
  const rows: [string, number, string?][] = [['Planned (due so far)', c.planned], ['Completed', c.completed], ['Partly done', c.partial, 'not counted as completed'], ['Cancelled', c.cancelled, 'not counted as completed'], ['Skipped', c.missed, 'not counted as completed'], ['Rescheduled', c.rescheduled, 'already included above, by how they ended'], ['Upcoming', c.upcoming, 'not planned yet, not counted'], ['Extra sessions', extra, 'done without a plan, not counted']];
  return (<div className={'card stack ' + (title === 'Skill' ? 'skill' : title === 'Physique' ? 'physique' : '')}><h2>{title}</h2>
    <p><b className="num" style={{ fontSize: 28 }}>{c.rate === null ? '—' : c.rate + '%'}</b> <span className="muted">{c.rate === null ? (c.planned === 0 ? 'Nothing was planned in this period yet.' : `Not enough data yet (${c.planned} planned, 3 needed).`) : `${c.completed} of ${c.planned} planned sessions completed`}</span></p>
    <p className="muted" style={{ fontSize: 13 }}>About <span className="num">{c.perWeek}</span> completed per week.</p>
    <div className="stack" style={{ gap: 4 }}>{rows.map(([n, v, h]) => <div key={n} className="row" style={{ justifyContent: 'space-between', fontSize: 14 }}><span>{n}{h && <span className="muted" style={{ fontSize: 11 }}> · {h}</span>}</span><b className="num">{v}</b></div>)}</div>
    {bars && <><BarChart data={bars} color={color} label={label} /><p className="muted" style={{ fontSize: 12 }}>Last 8 weeks. Filled = completed, outline = planned.</p></>}</div>);
}
export default function Consistency({ sessions, dated }: { sessions: SessionRow[]; dated: DatedRow[] }) {
  const [p, setP] = useState<Period>('four'); const today = iso(new Date()), r = periodRange(p, today);
  const by = (s: Sys) => dated.filter(d => d.system === s), ph = consistency(by('physique'), r.from, r.to, today), sk = consistency(by('skill'), r.from, r.to, today);
  return (<div className="stack">
    <div className="seg" role="group" aria-label="Period">{(['week', 'four', 'month'] as Period[]).map(k => <button key={k} aria-pressed={p === k} onClick={() => setP(k)}>{periodRange(k, today).label}</button>)}</div>
    <Card title="Physique" c={ph} extra={extraSessions(sessions, 'physique', r.from, r.to)} color="var(--accent-text)" bars={weeklyBars(by('physique'), today, 8)} label="Physique completed over planned sessions per week" />
    <Card title="Skill" c={sk} extra={extraSessions(sessions, 'skill', r.from, r.to)} color="var(--skill)" bars={weeklyBars(by('skill'), today, 8)} label="Skill completed over planned sessions per week" />
    <Card title="Combined overview" c={combine(ph, sk)} extra={extraSessions(sessions, 'all', r.from, r.to)} label="" />
    <details className="card"><summary style={{ cursor: 'pointer', fontWeight: 600 }}>How this is calculated</summary><div className="stack muted" style={{ fontSize: 13, marginTop: 8 }}>
      <p>Completion rate = completed sessions ÷ planned sessions.</p><p>Planned means a session that was due: its day has come and it is no longer waiting. Rest days are never planned or missed. Today’s session, if you haven’t done it yet, and future days are shown as Upcoming and are not counted.</p>
      <p>Only fully completed sessions count as completed. Partly done, cancelled and skipped sessions do not, but they are always listed so nothing is hidden. Their finished sets still count in your exercise progress and records.</p>
      <p>A session you moved counts once, on the day it ended up on, by how it ended. A skipped session that you moved away no longer exists as a separate row, so it is never counted twice. There are no streaks.</p>
      <p>A percentage appears once at least 3 sessions were planned in the period.</p></div></details>
  </div>);
}
