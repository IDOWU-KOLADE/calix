'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Shell from '@/components/Shell';
import ScheduleSheet, { statusOf } from '@/components/ScheduleSheet';
import { useApp } from '@/components/AppProvider';
import { useSkills } from '@/components/SkillsProvider';
import { useSchedule } from '@/components/ScheduleProvider';
import { supabase } from '@/lib/supabase';
import { DAY_NAMES } from '@/lib/routine';
import { Change, Slot, applyScheduleChanges, fetchScheduleWeek, fmtDayNum, fmtLong, fmtRange, fmtShort, fmtWeekday, hasSession, weekdayOf } from '@/lib/schedule';
import { System, addDays, isoDate, readActive, weekStart } from '@/lib/session';

const SYS: System[] = ['physique', 'skill'];
export default function SchedulePage() {
  const { uid, routine, saveRoutine, refreshWeek } = useApp(); const sk = useSkills(); const sched = useSchedule();
  const today = isoDate(), thisWeek = isoDate(weekStart());
  const [view, setView] = useState<'week' | 'agenda'>('week'); const [start, setStart] = useState(thisWeek);
  const [data, setData] = useState<Record<string, Slot[]>>({}); const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'); const [error, setError] = useState('');
  const [open, setOpen] = useState<{ system: System; date: string } | null>(null); const [note, setNote] = useState('');
  const weeks = useMemo(() => view === 'agenda' ? [start, isoDate(addDays(new Date(start + 'T00:00'), 7))] : [start], [view, start]);
  const load = useCallback(async () => {
    if (!supabase) return; setState('loading'); setError('');
    try {
      const act = uid ? readActive(uid) : null; const out: Record<string, Slot[]> = {};
      await Promise.all(weeks.flatMap(w => SYS.map(async s => {
        const slots = await fetchScheduleWeek(supabase!, s, w, today);
        out[`${s}:${w}`] = slots.map(x => act && (act.system ?? 'physique') === s && act.scheduledDate === x.date ? { ...x, locked: true, movable: false } : x);      // a workout running on this device also locks its day
      })));
      setData(out); setState('ready');
    } catch (e: any) {
      const m = String(e?.message || ''); setError(/schedule_week|function|schema cache/i.test(m) ? 'The schedule isn’t set up on the server yet. Run 007_schedule.sql in Supabase, then refresh.' : !navigator.onLine || /fetch|network/i.test(m) ? 'The schedule needs a connection. Check your internet and try again.' : m); setState('error');
    }
  }, [weeks, today, uid]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const h = () => { void load(); }; window.addEventListener('calix:schedule-changed', h); return () => window.removeEventListener('calix:schedule-changed', h); }, [load]);   // the weekly structure or a workout block changed
  const label = fmtRange;
  const shiftWeek = (n: number) => setStart(isoDate(addDays(new Date(start + 'T00:00'), 7 * n)));
  const off = Math.round((new Date(start + 'T00:00').getTime() - new Date(thisWeek + 'T00:00').getTime()) / (7 * 864e5));
  const slotsOf = (s: System, w: string) => data[`${s}:${w}`];
  const pastWeek = (w: string) => isoDate(addDays(new Date(w + 'T00:00'), 6)) < today;
  async function apply(system: System, date: string, plan: { changes: Change[] }, permanent: boolean) {
    if (!supabase) return;
    await applyScheduleChanges(supabase, system, today, plan.changes, permanent);
    if (permanent) {            // the database already swapped the two weekdays; bring this device's copy in line
      const [a, b] = plan.changes.map(c => weekdayOf(c.date));
      if (system === 'physique' && routine) { const r = [...routine]; [r[a], r[b]] = [r[b], r[a]]; await saveRoutine(r); } else if (system === 'skill') await sk.reload();
    }
    setOpen(null); setNote(permanent ? 'Done. Your weekly routine was updated too.' : 'Done. This week was changed. Your weekly routine is unchanged.');
    await Promise.all([load(), sched.refresh(), refreshWeek(), sk.refreshWeek()]);
  }
  // one session chip
  const chip = (system: System, s: Slot, w: string) => {
    const st = statusOf(s); const moved = slotsOf(system, w)?.find(x => x.movedFrom === s.date && x.date !== s.date);
    if (!hasSession(s)) return moved ? <div className="note" key={system}>{system === 'skill' ? 'Skill' : 'Physique'}: moved to {fmtShort(moved.date)}</div>
      : system === 'physique' ? <div className="note" key={system}>Rest day</div> : null;
    return (<button key={system} className={'sess' + (system === 'skill' ? ' skill' : '')} onClick={() => { setNote(''); setOpen({ system, date: s.date }); }}
      aria-label={`${system === 'skill' ? 'Skill' : 'Physique'}: ${s.name}, ${fmtLong(s.date)}, ${st.text}. Open actions.`}>
      <span className="row" style={{ justifyContent: 'space-between' }}><b style={{ wordBreak: 'break-word' }}>{s.name}</b><span className={'pill ' + st.cls}>{st.text}</span></span>
      <span className="muted" style={{ fontSize: 12 }}>{system === 'skill' ? 'Skill' : 'Physique'}{s.movedFrom ? ` · moved from ${fmtShort(s.movedFrom)}` : ''}{s.kind === 'row' && s.status === 'skipped' && !pastWeek(w) ? ' · tap to reschedule' : ''}</span></button>);
  };
  const day = (w: string, i: number, onlyBusy = false) => {
    const p = slotsOf('physique', w)?.[i], k = slotsOf('skill', w)?.[i]; if (!p || !k) return null;
    const busy = hasSession(p) || hasSession(k) || p.date === today || !!slotsOf('physique', w)?.find(x => x.movedFrom === p.date) || !!slotsOf('skill', w)?.find(x => x.movedFrom === k.date);
    if (onlyBusy && !busy) return null;
    const isToday = p.date === today;
    return (<div key={p.date} className={'daycard' + (isToday ? ' today' : '')} aria-current={isToday ? 'date' : undefined}>
      <div className="dayname"><b>{fmtWeekday(p.date)}</b><span className="muted">{fmtDayNum(p.date)}</span>{isToday && <span className="chip">Today</span>}</div>
      <div className="stack grow">{chip('physique', p, w)}{chip('skill', k, w)}</div></div>);
  };
  const o = open && slotsOf(open.system, weeks.find(w => slotsOf(open.system, w)?.some(x => x.date === open.date)) ?? start);
  const ow = open ? weeks.find(w => slotsOf(open.system, w)?.some(x => x.date === open.date)) ?? start : start;
  return (<Shell>
    <h1>Schedule</h1>
    <div className="seg2 sec" role="group" aria-label="View"><button aria-pressed={view === 'week'} onClick={() => setView('week')}>Week</button><button aria-pressed={view === 'agenda'} onClick={() => setView('agenda')}>Agenda</button></div>
    <div className="row sec" style={{ justifyContent: 'space-between' }}>
      <button className="iconbtn" aria-label="Previous week" disabled={off <= -12} onClick={() => shiftWeek(-1)}><ChevronLeft size={20} strokeWidth={1.5} /></button>
      <div style={{ textAlign: 'center' }}><b>{label(start)}</b>{off !== 0 && <div><button className="link" onClick={() => setStart(thisWeek)}>Back to this week</button></div>}</div>
      <button className="iconbtn" aria-label="Next week" disabled={off >= 12} onClick={() => shiftWeek(1)}><ChevronRight size={20} strokeWidth={1.5} /></button></div>
    {note && <p role="status" className="muted sec">{note}</p>}
    {state === 'loading' && !Object.keys(data).length && <p className="muted sec" role="status">Loading your schedule…</p>}
    {state === 'error' && <div className="card sec stack"><p role="alert">{error}</p><button className="btn" onClick={load}>Try again</button></div>}
    {state !== 'error' && Object.keys(data).length > 0 && (view === 'week'
      ? <div className="sec stack">{Array.from({ length: 7 }, (_, i) => day(start, i))}</div>
      : <div className="sec stack">{weeks.map(w => <div key={w} className="stack">{weeks.length > 1 && <h2 className="muted" style={{ fontSize: 13 }}>{label(w)}</h2>}{Array.from({ length: 7 }, (_, i) => day(w, i, true))}</div>)}
        <p className="muted" style={{ fontSize: 13 }}>Rest days with nothing planned are not listed.</p></div>)}
    <p className="muted sec" style={{ fontSize: 13 }}>Legend: Completed, Partly done, Missed, Cancelled and Planned. Changes made here affect the chosen week only, unless you choose to update your routine. Rescheduling needs a connection.</p>
    {open && o && <ScheduleSheet system={open.system} date={open.date} week={o} today={today} pastWeek={pastWeek(ow)} onClose={() => setOpen(null)} onApply={(p, perm) => apply(open.system, open.date, p, perm)} />}
  </Shell>);
}
