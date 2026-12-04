'use client';
import { useMemo, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import Sheet, { Lbl } from '@/components/Sheet';
import { LineChart } from '@/components/Chart';
import { useApp } from '@/components/AppProvider';
import { supabase } from '@/lib/supabase';
import { BodyKind, Units, fmtDateY, iso, toDisplay, toMetric, unitLabel } from '@/lib/stats';
import { Measure, deleteMeasure, saveMeasure, writeError } from '@/lib/tables';

const KINDS: { v: BodyKind; t: string }[] = [{ v: 'weight', t: 'Weight' }, { v: 'chest', t: 'Chest' }, { v: 'waist', t: 'Waist' }, { v: 'arms', t: 'Arms' }, { v: 'thighs', t: 'Thighs' }, { v: 'height', t: 'Height' }, { v: 'custom', t: 'Custom' }];
type Draft = { id?: string; kind: BodyKind; label: string; value: string; date: string; note: string };
export default function Body({ rows, reload, offline }: { rows: Measure[]; reload: () => Promise<void>; offline: boolean }) {
  const { units, setUnits } = useApp(); const [sel, setSel] = useState<string>('weight'), [d, setD] = useState<Draft | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [confirm, setConfirm] = useState(false);
  const labels = useMemo(() => [...new Set(rows.filter(r => r.kind === 'custom').map(r => r.label))].sort(), [rows]);
  const tabs = [...KINDS.filter(k => k.v !== 'custom').map(k => ({ id: k.v as string, t: k.t })), ...labels.map(l => ({ id: 'c:' + l, t: l }))];
  const mine = rows.filter(r => (sel.startsWith('c:') ? r.kind === 'custom' && r.label === sel.slice(2) : r.kind === sel)).sort((a, b) => a.date.localeCompare(b.date) || 0);
  const kind: BodyKind = sel.startsWith('c:') ? 'custom' : (sel as BodyKind), u = unitLabel(kind, units);
  const close = () => { setD(null); setErr(''); setConfirm(false); };
  async function save() {
    if (!d || !supabase) return; const v = Number(d.value);
    if (d.value.trim() === '' || !isFinite(v) || v <= 0) { setErr('Enter a value above 0.'); return; } if (d.kind === 'custom' && !d.label.trim()) { setErr('Name your custom measurement.'); return; } if (!d.date) { setErr('Choose a date.'); return; }
    setBusy(true); setErr('');
    try { await saveMeasure(supabase, { id: d.id, kind: d.kind, label: d.label, value: toMetric(d.kind, v, units), date: d.date, note: d.note }); await reload(); if (d.kind === 'custom') setSel('c:' + d.label.trim()); else setSel(d.kind); close(); }
    catch (e: any) { setErr(writeError(e, 'Saving the measurement')); } finally { setBusy(false); }
  }
  const startNew = () => { setErr(''); setD({ kind: kind, label: sel.startsWith('c:') ? sel.slice(2) : '', value: '', date: iso(new Date()), note: '' }); };
  const edit = (r: Measure) => { setErr(''); setD({ id: r.id, kind: r.kind, label: r.label, value: String(toDisplay(r.kind, r.value, units)), date: r.date, note: r.note }); };
  return (<div className="stack">
    {offline && <p className="note" role="status">You’re offline. Showing saved measurements. Changes need a connection.</p>}
    <p className="muted" style={{ fontSize: 13 }}>Optional. Track only what you want. Values are stored in kg and cm and converted for display.</p>
    <div className="seg2" role="group" aria-label="Units">{(['metric', 'imperial'] as Units[]).map(x => <button key={x} aria-pressed={units === x} onClick={() => setUnits(x)}>{x === 'metric' ? 'Metric (kg, cm)' : 'Imperial (lb, in)'}</button>)}</div>
    <div className="chips" role="group" aria-label="Measurement">{tabs.map(t => <button key={t.id} className="chipbtn" aria-pressed={sel === t.id} onClick={() => setSel(t.id)}>{t.t}</button>)}</div>
    <button className="btn primary" disabled={offline} onClick={startNew}><Plus size={18} strokeWidth={1.5} /> Add measurement</button>
    {mine.length === 0 ? <div className="card"><p className="muted">No entries for this measurement yet.</p></div> : <>
      <div className="card stack"><div className="stats3"><div><b className="num">{toDisplay(kind, mine[mine.length - 1].value, units)} {u}</b><span>latest</span></div><div><b className="num">{mine.length}</b><span>entries</span></div>
          <div><b className="num">{mine.length > 1 ? (toDisplay(kind, mine[mine.length - 1].value, units) - toDisplay(kind, mine[0].value, units) > 0 ? '+' : '') + Math.round((toDisplay(kind, mine[mine.length - 1].value, units) - toDisplay(kind, mine[0].value, units)) * 10) / 10 + ' ' + u : '—'}</b><span>since first</span></div></div>
        <LineChart points={mine.map(r => ({ date: r.date, value: toDisplay(kind, r.value, units) }))} unit={' ' + u} label={`${sel.startsWith('c:') ? sel.slice(2) : sel} over time in ${u}`} lowerIsBetter={false} /></div>
      <div className="stack">{[...mine].reverse().slice(0, 40).map(r => <div key={r.id} className="card" style={{ padding: 12 }}><div className="row" style={{ gap: 8 }}><div className="grow" style={{ wordBreak: 'break-word' }}><b className="num">{toDisplay(r.kind, r.value, units)} {unitLabel(r.kind, units)}</b><span className="muted" style={{ fontSize: 12, display: 'block' }}>{fmtDateY(r.date)}</span>{r.note && <span className="muted" style={{ fontSize: 13, display: 'block' }}>{r.note}</span>}</div>
          <button className="iconbtn" aria-label={`Edit entry from ${fmtDateY(r.date)}`} disabled={offline} onClick={() => edit(r)}><Pencil size={16} strokeWidth={1.5} /></button></div></div>)}</div></>}
    {d && <Sheet title={d.id ? 'Edit measurement' : 'Add measurement'} onClose={close} busy={busy}>
      <Lbl id="bk">What</Lbl><select id="bk" className="in" value={d.kind} disabled={!!d.id} onChange={e => setD({ ...d, kind: e.target.value as BodyKind })}>{KINDS.map(k => <option key={k.v} value={k.v}>{k.t}</option>)}</select>
      {d.kind === 'custom' && <><Lbl id="bl">Name</Lbl><input id="bl" className="in" placeholder="e.g. Neck" value={d.label} onChange={e => setD({ ...d, label: e.target.value })} /></>}
      <Lbl id="bv">Value ({unitLabel(d.kind, units)})</Lbl><input id="bv" className="in num" inputMode="decimal" value={d.value} onChange={e => setD({ ...d, value: e.target.value })} />
      <Lbl id="bd">Date</Lbl><input id="bd" className="in" type="date" max={iso(new Date())} value={d.date} onChange={e => setD({ ...d, date: e.target.value })} />
      <Lbl id="bn">Note (optional)</Lbl><textarea id="bn" className="input" value={d.note} onChange={e => setD({ ...d, note: e.target.value })} />
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      {d.id && (confirm ? <button className="btn danger" disabled={busy} onClick={async () => { setBusy(true); try { await deleteMeasure(supabase!, d.id!); await reload(); close(); } catch (e: any) { setErr(writeError(e, 'Deleting the entry')); } finally { setBusy(false); } }}>Yes, delete this entry</button> : <button className="btn danger" onClick={() => setConfirm(true)}>Delete entry</button>)}</Sheet>}
  </div>);
}
