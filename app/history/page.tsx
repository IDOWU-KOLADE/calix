'use client';
import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ListFilter, Rows3, X } from 'lucide-react';
import Shell from '@/components/Shell';
import SessionDetail from '@/components/history/SessionDetail';
import { STATUS, fmtDur, sessionTotals } from '@/components/history/shared';
import { useApp } from '@/components/AppProvider';
import { useTraining } from '@/lib/training';
import { Filters, HItem, NO_FILTERS, activeFilters, addMonths, applyFilters, buildItems, fmtDate, fmtDateY, iso, monthGrid, monthLabel, parse } from '@/lib/stats';

const DOWS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export default function History() {
  const { uid } = useApp(); const { data, status, error, reload } = useTraining(uid);
  const [view, setView] = useState<'timeline' | 'calendar'>('timeline'), [f, setF] = useState<Filters>(NO_FILTERS), [sheet, setSheet] = useState(false);
  const [month, setMonth] = useState(() => iso(new Date()).slice(0, 8) + '01'), [day, setDay] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null), [skipped, setSkipped] = useState<HItem | null>(null);
  const items = useMemo(() => (data ? applyFilters(buildItems(data.sessions, data.dated), f) : []), [data, f]);
  const skills = useMemo(() => [...new Set((data?.sessions ?? []).flatMap(s => s.exercises.map(e => e.skill).filter((x): x is string => !!x)))].sort(), [data]);
  const names = useMemo(() => [...new Set((data?.sessions ?? []).flatMap(s => s.exercises.map(e => e.name)))].sort(), [data]);
  const open = openKey ? data?.sessions.find(s => 's:' + s.id === openKey) ?? null : null;
  const n = activeFilters(f), today = iso(new Date());
  const card = (i: HItem) => {
    const st = STATUS[i.status], t = i.session ? sessionTotals(i.session) : null;
    return (<button key={i.key} className={'sess' + (i.system === 'skill' ? ' skill' : '')} onClick={() => (i.session ? setOpenKey(i.key) : setSkipped(i))}
      aria-label={`${i.system === 'skill' ? 'Skill' : 'Physique'}: ${i.name}, ${fmtDateY(i.date)}, ${st.text}. Open details.`}>
      <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}><b style={{ wordBreak: 'break-word' }}>{i.name}</b><span className={'pill ' + st.cls}>{st.text}</span></span>
      <span className="muted" style={{ fontSize: 12 }}>{i.system === 'skill' ? 'Skill' : 'Physique'} · {fmtDate(i.date)}{t ? ` · ${t.exDone}/${t.ex} exercises · ${t.setsDone} sets · ${fmtDur(i.session!.activeSeconds)}` : ' · nothing recorded'}</span>
      {(i.rescheduledFrom || t?.edited) && <span className="chips" style={{ marginTop: 4 }}>{i.rescheduledFrom && <span className="pill moved">Rescheduled</span>}{t?.edited && <span className="chip">Corrected</span>}</span>}
    </button>);
  };
  const body = () => {
    if (status === 'loading' && !data) return <p className="muted" role="status">Loading your history…</p>;
    if (status === 'error' && !data) return <div className="card stack"><p className="err" role="alert">{error}</p><button className="btn" onClick={reload}>Try again</button></div>;
    if (!data || (data.sessions.length === 0 && !data.dated.some(d => d.status === 'skipped'))) return <div className="card"><p className="muted">No sessions yet. Finish a workout and it will appear here with every set.</p></div>;
    if (view === 'calendar') {
      const by = new Map<string, HItem[]>(); items.forEach(i => by.set(i.date, [...(by.get(i.date) ?? []), i]));
      const sel = day ? by.get(day) ?? [] : [];
      return (<div className="stack">
        <div className="row" style={{ justifyContent: 'space-between' }}><button className="iconbtn" aria-label="Previous month" onClick={() => { setMonth(addMonths(month, -1)); setDay(null); }}><ChevronLeft size={20} strokeWidth={1.5} /></button>
          <b>{monthLabel(month)}</b><button className="iconbtn" aria-label="Next month" onClick={() => { setMonth(addMonths(month, 1)); setDay(null); }}><ChevronRight size={20} strokeWidth={1.5} /></button></div>
        <div className="cal" role="grid" aria-label={monthLabel(month)}>
          {DOWS.map((d, i) => <span key={i} className="calh" role="columnheader">{d}</span>)}
          {monthGrid(month).map(d => { const list = by.get(d) ?? [], inM = d.slice(0, 7) === month.slice(0, 7);
            return (<button key={d} role="gridcell" className={'calc' + (inM ? '' : ' out') + (d === today ? ' today' : '') + (d === day ? ' sel' : '')} aria-label={`${fmtDateY(d)}, ${list.length} session${list.length === 1 ? '' : 's'}`} onClick={() => setDay(d === day ? null : d)}>
              <span className="num">{parse(d).getDate()}</span>
              <span className="dots">{list.slice(0, 3).map(i => <i key={i.key} className={'cd ' + (i.system === 'skill' ? 'sk ' : '') + i.status} />)}</span></button>); })}
        </div>
        <p className="muted" style={{ fontSize: 12 }}>Lime = Physique, blue = Skill. Filled = completed, ring = partly done, red ring = cancelled, grey = skipped.</p>
        {day && <div className="stack"><h2>{fmtDateY(day)}</h2>{sel.length ? sel.map(card) : <p className="muted">Nothing on this day{n ? ' (with these filters)' : ''}.</p>}</div>}
      </div>);
    }
    if (!items.length) return <div className="card stack"><p className="muted">No sessions match these filters.</p><button className="btn" onClick={() => setF(NO_FILTERS)}>Clear filters</button></div>;
    const groups: [string, HItem[]][] = []; items.forEach(i => { const m = monthLabel(i.date.slice(0, 8) + '01'); const g = groups[groups.length - 1]; if (g && g[0] === m) g[1].push(i); else groups.push([m, [i]]); });
    return (<div className="stack">{groups.map(([m, list]) => <div key={m} className="stack"><h2 className="muted" style={{ fontSize: 14 }}>{m}</h2>{list.map(card)}</div>)}
      {data.capped && <p className="muted" style={{ fontSize: 12 }}>Showing your most recent sessions.</p>}</div>);
  };
  return (<Shell>
    <h1>History</h1>
    <div className="row sec" style={{ gap: 8 }}>
      <div className="seg2 grow" role="group" aria-label="View"><button aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}><Rows3 size={16} strokeWidth={1.5} style={{ verticalAlign: -3 }} /> Timeline</button><button aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}><CalendarDays size={16} strokeWidth={1.5} style={{ verticalAlign: -3 }} /> Calendar</button></div>
      <button className="iconbtn big" aria-label={n ? `Filters, ${n} active` : 'Filters'} onClick={() => setSheet(true)} style={{ position: 'relative' }}><ListFilter size={20} strokeWidth={1.5} />{n > 0 && <span className="badge">{n}</span>}</button></div>
    {n > 0 && <div className="chips" style={{ marginTop: 8 }}>{(Object.keys(NO_FILTERS) as (keyof Filters)[]).filter(k => f[k] !== NO_FILTERS[k]).map(k => <button key={k} className="chipbtn" onClick={() => setF({ ...f, [k]: NO_FILTERS[k] })}>{k === 'status' ? STATUS[f.status as string]?.text ?? 'Rescheduled' : String(f[k])} <X size={12} style={{ verticalAlign: -1 }} /></button>)}</div>}
    {status === 'offline' && data && <p className="note" role="status">You’re offline. Showing the history saved on this device; corrections need a connection.</p>}
    <div className="sec">{body()}</div>
    {open && <SessionDetail key={open.id} s={open} onClose={() => setOpenKey(null)} onSaved={reload} />}
    {skipped && <div className="overlay" onClick={() => setSkipped(null)}><div className="sheet stack" role="dialog" aria-label="Skipped session" onClick={e => e.stopPropagation()}>
      <h2>{skipped.name}</h2><p className="muted">{skipped.system === 'skill' ? 'Skill' : 'Physique'} · {fmtDateY(skipped.date)}</p><span className="pill skip" style={{ width: 'fit-content' }}>Skipped</span>
      <p className="muted">This planned session was not done and nothing was recorded. {skipped.rescheduledFrom ? `It had been moved here from ${fmtDateY(skipped.rescheduledFrom)}.` : ''}</p><button className="btn" onClick={() => setSkipped(null)}>Close</button></div></div>}
    {sheet && <div className="overlay" onClick={() => setSheet(false)}><div className="sheet stack" role="dialog" aria-label="Filter history" onClick={e => e.stopPropagation()}>
      <div className="row"><h2 className="grow">Filter history</h2><button className="iconbtn" aria-label="Close filters" onClick={() => setSheet(false)}><X size={20} strokeWidth={1.5} /></button></div>
      <div className="stack"><div className="row" style={{ gap: 8 }}><div className="grow stack" style={{ gap: 4 }}><label className="muted" style={{ fontSize: 12 }} htmlFor="ff">From</label><input id="ff" className="in" type="date" value={f.from} max={f.to || undefined} onChange={e => setF({ ...f, from: e.target.value })} /></div>
        <div className="grow stack" style={{ gap: 4 }}><label className="muted" style={{ fontSize: 12 }} htmlFor="ft">To</label><input id="ft" className="in" type="date" value={f.to} min={f.from || undefined} onChange={e => setF({ ...f, to: e.target.value })} /></div></div></div>
      <div className="stack" style={{ gap: 4 }}><span className="muted" style={{ fontSize: 12 }}>Session type</span><div className="seg" role="group" aria-label="Session type">{(['all', 'physique', 'skill'] as const).map(v => <button key={v} aria-pressed={f.system === v} onClick={() => setF({ ...f, system: v })}>{v === 'all' ? 'All' : v === 'physique' ? 'Physique' : 'Skill'}</button>)}</div></div>
      <div className="stack" style={{ gap: 4 }}><label className="muted" style={{ fontSize: 12 }} htmlFor="fs">Skill</label><select id="fs" className="in" value={f.skill} onChange={e => setF({ ...f, skill: e.target.value })}><option value="">Any skill</option>{skills.map(s => <option key={s}>{s}</option>)}</select></div>
      <div className="stack" style={{ gap: 4 }}><label className="muted" style={{ fontSize: 12 }} htmlFor="fe">Exercise</label><input id="fe" className="in" list="hx" placeholder="Any exercise" value={f.exercise} onChange={e => setF({ ...f, exercise: e.target.value })} /><datalist id="hx">{names.map(x => <option key={x} value={x} />)}</datalist></div>
      <div className="stack" style={{ gap: 4 }}><label className="muted" style={{ fontSize: 12 }} htmlFor="fst">Status</label><select id="fst" className="in" value={f.status} onChange={e => setF({ ...f, status: e.target.value as Filters['status'] })}><option value="all">Any status</option><option value="completed">Completed</option><option value="skipped">Skipped</option><option value="rescheduled">Rescheduled</option><option value="partial">Partially completed</option><option value="cancelled">Cancelled</option></select></div>
      {(f.skill || f.exercise.trim()) && <p className="muted" style={{ fontSize: 12 }}>Skill and exercise filters look inside saved sessions, so skipped days (nothing recorded) are hidden.</p>}
      <button className="btn primary" onClick={() => setSheet(false)}>Show {items.length} result{items.length === 1 ? '' : 's'}</button><button className="btn" onClick={() => setF(NO_FILTERS)}>Clear all filters</button></div></div>}
  </Shell>);
}
