'use client';
import { useEffect, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { useSkills } from '@/components/SkillsProvider';
import { supabase } from '@/lib/supabase';
import { clampRest } from '@/lib/repo';
import { promptInstall, useInstallState } from '@/lib/pwa';
import { downloadBlob, exportAllData } from '@/lib/exportData';
import { physiquePdf, skillPdf, pdfFileName, shareOrDownloadPdf } from '@/lib/routinePdf';
import { DELETE_WORD, deleteAccount } from '@/lib/account';
import { writeError } from '@/lib/tables';

// ---- Your name ----
export function NameCard() {
  const { displayName, setDisplayName } = useApp();
  const [v, setV] = useState(displayName); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => setV(displayName), [displayName]);
  async function save() { setBusy(true); setMsg(''); setErr(''); try { await setDisplayName(v); setMsg(v.trim() ? 'Name saved.' : 'Name removed.'); } catch (e) { setErr(writeError(e, 'Saving your name')); } finally { setBusy(false); } }
  return (<div className="sec card stack"><h2>Your name</h2>
    <label htmlFor="dn" className="muted">Shown in your Home greeting. Optional.</label>
    <input id="dn" className="txtinp" value={v} maxLength={40} placeholder="e.g. Alex" onChange={e => { setV(e.target.value); setMsg(''); }} />
    <button className="btn" disabled={busy || v.trim() === displayName.trim()} onClick={save}>{busy ? 'Saving…' : 'Save name'}</button>
    {msg && <p role="status" className="muted">{msg}</p>}{err && <p role="alert" className="err">{err}</p>}</div>);
}

// ---- Workout defaults (rest timers) ----
function Rest({ id, label, value, onCommit }: { id: string; label: string; value: number; onCommit: (n: number) => void }) {
  const [t, setT] = useState(String(value)); useEffect(() => setT(String(value)), [value]);
  const commit = (n: number) => { const c = clampRest(Number.isFinite(n) ? n : value); setT(String(c)); if (c !== value) onCommit(c); };
  return (<div className="row" style={{ justifyContent: 'space-between' }}><label htmlFor={id} style={{ fontWeight: 600 }}>{label}</label>
    <span className="row" style={{ gap: 6 }}><button className="iconbtn" aria-label={`${label}: 5 seconds less`} onClick={() => commit(value - 5)}>−</button>
      <input id={id} className="numinp" inputMode="numeric" value={t} onChange={e => setT(e.target.value.replace(/\D/g, ''))} onBlur={() => commit(parseInt(t, 10))} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <button className="iconbtn" aria-label={`${label}: 5 seconds more`} onClick={() => commit(value + 5)}>+</button><span className="muted">s</span></span></div>);
}
export function WorkoutDefaults() {
  const { defaults, setRestDefaults } = useApp();
  return (<div className="sec card stack"><h2>Workout defaults</h2>
    <Rest id="rs" label="Rest between sets" value={defaults.set} onCommit={n => setRestDefaults(n, defaults.exercise)} />
    <Rest id="re" label="Rest between exercises" value={defaults.exercise} onCommit={n => setRestDefaults(defaults.set, n)} />
    <p className="muted" style={{ fontSize: 13 }}>Used when an exercise has no rest of its own (5 to 3600 seconds). Exercises that set their own rest keep it. Applies to workouts you start from now on.</p></div>);
}

// ---- Install ----
export function InstallCard() {
  const s = useInstallState(); const [note, setNote] = useState('');
  async function go() { const r = await promptInstall(); setNote(r === 'accepted' ? 'Installing…' : r === 'dismissed' ? 'No problem. You can install later from here.' : 'Your browser did not offer an install prompt. Use its menu: “Install app” or “Add to Home screen”.'); }
  return (<div className="sec card stack"><h2>Install CALIX</h2>
    {s.standalone ? <p className="muted">CALIX is installed on this device.</p>
      : s.canPrompt ? <><p className="muted">Install CALIX like an app: it opens from your home screen, full screen, and can open without a connection.</p><button className="btn primary" onClick={go}>Install CALIX</button></>
      : s.ios ? <p className="muted">On iPhone or iPad: tap the Share button in Safari, then <b>Add to Home Screen</b>, then open CALIX from the new icon. This is also needed for reminders on iOS.</p>
      : <p className="muted">Use your browser’s menu: <b>Install app</b> or <b>Add to Home screen</b> (on desktop, the install icon in the address bar). Your browser may only offer this after you have used CALIX for a moment.</p>}
    {note && <p role="status" className="muted">{note}</p>}</div>);
}

// ---- Your data: export + routine PDFs ----
export function DataCard() {
  const { email, routine, workouts, displayName } = useApp(); const { data: sk } = useSkills();      // displayName = the name saved under "Your name" (used in PDF titles)
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [scope, setScope] = useState('physique:all'); const canShare = typeof navigator !== 'undefined' && !!(navigator as any).canShare;
  async function exp() {
    if (!supabase) return; setBusy(true); setErr(''); setMsg(''); setProg('Reading your data…');
    try {
      const r = await exportAllData(supabase, email, (d, t) => setProg(`Reading your data… ${d} of ${t}`));
      downloadBlob(`calix-data-${new Date().toISOString().slice(0, 10)}.zip`, new Blob([r.zip as BlobPart], { type: 'application/zip' }));
      setMsg(r.failed.length ? `Downloaded, but these parts could not be read and are missing: ${r.failed.join(', ')}. Try again when you are online.` : 'Your data was downloaded as a ZIP (JSON, CSV and a readable training log).');
    } catch (e) { setErr(writeError(e, 'Exporting your data')); } finally { setBusy(false); setProg(''); }
  }
  function build(): { name: string; bytes: Uint8Array } | null {
    const [kind, arg] = scope.split(':');
    if (kind === 'physique') { const w = arg === 'all' ? null : workouts.find(x => x.id === arg); return { name: pdfFileName(w ? `calix-${w.name}` : 'calix-physique-routine') + '.pdf', bytes: physiquePdf(routine, workouts, arg === 'all' ? 'all' : arg, displayName) }; }
    if (kind === 'skill') return { name: `calix-skill-${arg}.pdf`, bytes: skillPdf(sk, arg === 'sessions' ? 'training' : 'progression', displayName) };
    return null;
  }
  async function pdf(mode: 'share' | 'download') {
    setErr(''); setMsg(''); try { const f = build(); if (!f) return; const r = await shareOrDownloadPdf(f.name, f.bytes, mode); if (r !== 'cancelled') setMsg(r === 'shared' ? 'Shared.' : 'PDF downloaded.'); } catch (e: any) { setErr(e?.message || 'Could not create the PDF.'); }
  }
  return (<div className="sec card stack"><h2>Your data</h2>
    <p className="muted">Download everything saved in your account: training history, skills, records, milestones, journal, body measurements, schedule and corrections.</p>
    <button className="btn" disabled={busy} onClick={exp}><Download size={18} strokeWidth={1.5} /> {busy ? prog || 'Working…' : 'Export my data (ZIP)'}</button>
    <h3 style={{ marginTop: 8 }}>Routine PDF</h3>
    <p className="muted" style={{ fontSize: 13 }}>Your current saved routine only: names, sets, targets, rest and notes. No history, journal or measurements.</p>
    <label htmlFor="pdfscope" className="muted">What to include</label>
    <select id="pdfscope" className="txtinp" value={scope} onChange={e => setScope(e.target.value)}>
      <option value="physique:all">Whole physique routine (week overview + every day's exercises)</option>
      {workouts.map(w => <option key={w.id} value={`physique:${w.id}`}>Workout: {w.name}</option>)}
      <option value="skill:progression">Skill progression (stages and drills)</option><option value="skill:sessions">Skill training (sessions and schedule)</option></select>
    <div className="row"><button className="btn grow" onClick={() => pdf('download')}><Download size={18} strokeWidth={1.5} /> Download PDF</button>{canShare && <button className="btn grow" onClick={() => pdf('share')}><Share2 size={18} strokeWidth={1.5} /> Share</button>}</div>
    {msg && <p role="status" className="muted">{msg}</p>}{err && <p role="alert" className="err">{err}</p>}</div>);
}

// ---- Delete account ----
export function DeleteCard() {
  const { uid } = useApp(); const [open, setOpen] = useState(false); const [typed, setTyped] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go() {
    if (!supabase) return; setBusy(true); setErr('');
    try { await deleteAccount(supabase, uid, typed); location.replace('/'); }
    catch (e: any) { setErr(writeError(e, 'Deleting your account')); setBusy(false); }
  }
  return (<div className="sec card stack"><h2>Delete account</h2>
    {!open ? (<><p className="muted">Permanently delete your account and everything in it. You can export your data first.</p><button className="btn danger" onClick={() => setOpen(true)}>Delete my account…</button></>) : (<>
      <p className="err" role="alert"><b>This cannot be undone.</b></p>
      <p className="muted">Deleted for good: your routine, workouts, skills, every saved session, records, journal, body measurements, reminders and your profile picture. CALIX also clears what it stored on this device. Other devices signed in to this account stop working.</p>
      <label htmlFor="delw" className="muted">Type {DELETE_WORD} to confirm</label>
      <input id="delw" className="txtinp" autoComplete="off" autoCapitalize="characters" value={typed} onChange={e => setTyped(e.target.value)} />
      <button className="btn danger" disabled={busy || typed !== DELETE_WORD} onClick={go}>{busy ? 'Deleting…' : 'Delete everything'}</button>
      <button className="btn" disabled={busy} onClick={() => { setOpen(false); setTyped(''); setErr(''); }}>Keep my account</button>
      {err && <p role="alert" className="err">{err}</p>}</>)}</div>);
}
