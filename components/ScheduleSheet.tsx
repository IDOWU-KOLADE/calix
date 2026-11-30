'use client';
import { useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { fmtLong, fmtShort, Plan, Slot, applyPlan, canUpdateRoutine, contentOf, hasSession, isClosed, planMove, planShift, planSwap, suggestDay, weekdayOf } from '@/lib/schedule';
import { DAY_NAMES } from '@/lib/routine';
import type { System } from '@/lib/session';

export function statusOf(s: Slot): { text: string; cls: string } {
  if (s.kind === 'row') return ({ completed: { text: 'Completed', cls: 'ok' }, partial: { text: 'Partly done', cls: 'partial' }, cancelled: { text: 'Cancelled', cls: 'cancel' }, skipped: { text: 'Missed', cls: 'skip' } } as any)[s.status ?? ''] ?? { text: 'Planned', cls: '' };
  return { text: 'Planned', cls: '' };
}
type Ok = Extract<Plan, { ok: true }>; type Mode = 'info' | 'where' | 'how' | 'review';

export default function ScheduleSheet({ system, date, week, today, pastWeek, onClose, onApply }:
  { system: System; date: string; week: Slot[]; today: string; pastWeek: boolean; onClose: () => void; onApply: (p: Ok, permanent: boolean) => Promise<void> }) {
  const slot = week.find(s => s.date === date)!;
  const [mode, setMode] = useState<Mode>('info'); const [target, setTarget] = useState(''); const [plan, setPlan] = useState<Ok | null>(null);
  const [how, setHow] = useState<'swap' | 'shift'>('swap'); const [scope, setScope] = useState<'week' | 'routine'>('week'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const missed = slot.kind === 'row' && slot.status === 'skipped' && !pastWeek;
  const suggestion = missed ? suggestDay(week, date, today) : null;
  const st = statusOf(slot), label = system === 'skill' ? 'Skill' : 'Physique';
  const closed = isClosed(slot), canMove = hasSession(slot) && slot.movable && !pastWeek;
  const choose = (to: string) => {
    setErr(''); const t = week.find(s => s.date === to)!; setTarget(to);
    if (!hasSession(t)) { const p = planMove(week, date, to, today); if (!p.ok) { setErr(p.reason); return; } setPlan(p); setScope('week'); setMode('review'); } else setMode('how');
  };
  const review = () => { const p = how === 'swap' ? planSwap(week, date, target, today) : planShift(week, date, target, today); if (!p.ok) { setErr(p.reason); return; } setPlan(p); setScope('week'); setMode('review'); };
  const sentence = (p: Ok) => {
    const nm = slot.name ?? 'This session';
    if (p.kind === 'move') return `Move ${nm} from ${fmtShort(date)} to ${fmtShort(p.changes.find(c => c.content)!.date)}.`;
    if (p.kind === 'swap') { const o = week.find(s => s.date === target)!; return `Swap ${nm} (${fmtShort(date)}) with ${o.name} (${fmtShort(target)}).`; }
    return `Put ${nm} on ${fmtShort(target)} and shift the sessions that were in the way one day later each.`;
  };
  async function confirm() { if (!plan) return; setBusy(true); setErr(''); try { await onApply(plan, scope === 'routine' && canUpdateRoutine(plan)); } catch (e: any) { setErr(e?.message || 'Could not change the schedule.'); setBusy(false); } }
  const after = plan ? applyPlan(week, plan.changes) : [];
  const [w1, w2] = plan && canUpdateRoutine(plan) ? plan.changes.map(c => weekdayOf(c.date)) : [0, 0];
  return (<div className="overlay" onClick={busy ? undefined : onClose}>
    <div className="sheet stack" role="dialog" aria-label={`${label} session actions`} onClick={e => e.stopPropagation()}>
      <div className="row">{mode !== 'info' && <button className="iconbtn" aria-label="Back" disabled={busy} onClick={() => { setErr(''); setMode(mode === 'review' ? (hasSession(week.find(s => s.date === target)!) ? 'how' : 'where') : mode === 'how' ? 'where' : 'info'); }}><ArrowLeft size={20} strokeWidth={1.5} /></button>}
        <h2 className="grow">{mode === 'info' ? (slot.name ?? 'Session') : mode === 'where' ? 'Move to which day?' : mode === 'how' ? 'That day already has a session' : 'Review the change'}</h2>
        <button className="iconbtn" aria-label="Close" disabled={busy} onClick={onClose}><X size={20} strokeWidth={1.5} /></button></div>

      {mode === 'info' && (<>
        <div className="row" style={{ flexWrap: 'wrap' }}><span className="chip">{label}</span><span className={'pill ' + st.cls}>{st.text}</span>{slot.movedFrom && <span className="pill moved">Moved from {fmtShort(slot.movedFrom)}</span>}</div>
        <p className="muted">{fmtLong(date)}</p>
        {closed && <p className="muted">This session is finished, so it can’t be moved or changed.</p>}
        {slot.locked && <p role="status" className="muted">A workout is in progress on this day, so it can’t be moved right now.</p>}
        {pastWeek && !closed && <p className="muted">Past weeks can’t be changed.</p>}
        {missed && !slot.locked && (<div className="card stack" style={{ background: 'var(--surface2)' }}>
          <h2>Missed</h2>
          {suggestion ? (<><p className="muted">You can still fit it in this week. Suggested: <b style={{ color: 'var(--text)' }}>{fmtLong(suggestion)}</b> (a free day).</p>
            <button className="btn primary" onClick={() => choose(suggestion)}>Move to {fmtShort(suggestion)}</button>
            <button className="btn" onClick={() => setMode('where')}>Choose another day</button></>)
            : (<><p className="muted">No free day is left this week, so it stays Skipped. Sessions never carry over to next week. You can still put it on a day and shift the later sessions.</p>
              <button className="btn" onClick={() => setMode('where')}>Choose a day</button></>)}
          <button className="btn" onClick={onClose}>Leave as skipped</button></div>)}
        {canMove && !missed && <button className="btn primary" onClick={() => setMode('where')}>Move or swap…</button>}
        <p className="muted" style={{ fontSize: 13 }}>Moving or swapping changes this week only. Your weekly routine stays as it is unless you choose to update it.</p>
      </>)}

      {mode === 'where' && (<>
        <p className="muted">Pick the new day for {slot.name} ({fmtShort(date)}). Only today and later days in this week are possible.</p>
        <div className="stack">{week.filter(s => s.date !== date).map(s => {
          const why = s.date < today ? 'Already passed' : isClosed(s) ? 'Finished' : s.locked ? 'In progress' : hasSession(s) && !s.movable ? 'Can’t be moved' : '';
          return (<button key={s.date} className="opt" disabled={!!why} onClick={() => choose(s.date)} aria-label={`${fmtLong(s.date)}: ${hasSession(s) ? s.name : 'rest day'}${why ? ', ' + why : ''}`}>
            <span className="grow"><b>{fmtShort(s.date)}</b> · {hasSession(s) ? s.name : 'Free day'}</span><span className="muted" style={{ fontSize: 13 }}>{why || (hasSession(s) ? 'Swap or shift' : 'Move here')}</span></button>);
        })}</div></>)}

      {mode === 'how' && (() => { const o = week.find(s => s.date === target)!, sw = planSwap(week, date, target, today), sh = planShift(week, date, target, today); return (<>
        <p className="muted">{fmtLong(target)} already has <b style={{ color: 'var(--text)' }}>{o.name}</b>. Nothing is overwritten and nothing disappears. Choose what should happen:</p>
        <label className={'opt' + (how === 'swap' ? ' on' : '')} style={sw.ok ? undefined : { opacity: .5 }}><input type="radio" name="how" checked={how === 'swap'} disabled={!sw.ok} onChange={() => setHow('swap')} />
          <span className="grow"><b>Swap places</b><br /><span className="muted" style={{ fontSize: 13 }}>{sw.ok ? `${slot.name} goes to ${fmtShort(target)}, ${o.name} goes to ${fmtShort(date)}.` : sw.reason}</span></span></label>
        <label className={'opt' + (how === 'shift' ? ' on' : '')} style={sh.ok ? undefined : { opacity: .5 }}><input type="radio" name="how" checked={how === 'shift'} disabled={!sh.ok} onChange={() => setHow('shift')} />
          <span className="grow"><b>Insert and shift later sessions</b><br /><span className="muted" style={{ fontSize: 13 }}>{sh.ok ? `${slot.name} goes to ${fmtShort(target)}. ${sh.changes.filter(c => c.content && c.date !== target).map(c => `${c.content!.name} moves to ${fmtShort(c.date)}`).join(', ') || 'Nothing else moves'}.` : sh.reason}</span></span></label>
        {err && <p role="alert" className="err">{err}</p>}
        <button className="btn primary" disabled={!(how === 'swap' ? sw.ok : sh.ok)} onClick={() => { setHow(how === 'swap' && !sw.ok ? 'shift' : how); review(); }}>Review</button></>); })()}

      {mode === 'review' && plan && (<>
        <p><b>{sentence(plan)}</b></p>
        <div className="cmp" role="table" aria-label="Before and after">
          <div className="muted" role="columnheader">Now</div><div className="muted" role="columnheader">After</div>
          {after.map(d => { const ch = (contentOf(d.slot)?.ref ?? null) !== (d.content?.ref ?? null) || (contentOf(d.slot) === null) !== (d.content === null);
            return (<div key={d.date} style={{ display: 'contents' }}>
              <div className="cell" role="cell">{fmtShort(d.date)} · {contentOf(d.slot)?.name ?? 'Rest'}</div>
              <div className={'cell' + (ch ? ' changed' : '')} role="cell">{fmtShort(d.date)} · {d.content?.name ?? 'Rest'}</div></div>); })}
        </div>
        {canUpdateRoutine(plan) ? (<div className="stack"><h2>How long should this last?</h2>
          <label className={'opt' + (scope === 'week' ? ' on' : '')}><input type="radio" name="scope" checked={scope === 'week'} onChange={() => setScope('week')} />
            <span className="grow"><b>This week only</b><br /><span className="muted" style={{ fontSize: 13 }}>Your weekly routine stays exactly as it is.</span></span></label>
          <label className={'opt' + (scope === 'routine' ? ' on' : '')}><input type="radio" name="scope" checked={scope === 'routine'} onChange={() => setScope('routine')} />
            <span className="grow"><b>Update my routine too</b><br /><span className="muted" style={{ fontSize: 13 }}>From now on, {DAY_NAMES[w1]} and {DAY_NAMES[w2]} are swapped in your weekly routine, every week.</span></span></label></div>)
          : <p className="muted" style={{ fontSize: 13 }}>This changes this week only. Your weekly routine isn’t touched.</p>}
        {err && <p role="alert" className="err">{err}</p>}
        <button className="btn primary" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : scope === 'routine' && canUpdateRoutine(plan) ? 'Confirm and update my routine' : 'Confirm for this week'}</button>
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button></>)}
    </div></div>);
}
