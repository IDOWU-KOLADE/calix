'use client';
import { useMemo, useState } from 'react';
import { Pencil, Plus, Search } from 'lucide-react';
import Sheet, { Lbl } from '@/components/Sheet';
import { supabase } from '@/lib/supabase';
import type { Skill } from '@/lib/skills';
import { fmtDateY, iso } from '@/lib/stats';
import { Entry, JournalCat, deleteEntry, parseTags, saveEntry, searchEntries, writeError } from '@/lib/tables';

const CATS: { v: JournalCat | 'all'; t: string }[] = [{ v: 'all', t: 'All' }, { v: 'physique', t: 'Physique' }, { v: 'skill', t: 'Skill' }, { v: 'general', t: 'General' }];
type Draft = Partial<Entry> & { tagText?: string };
export default function Journal({ entries, skills, names, reload, offline }: { entries: Entry[]; skills: Skill[]; names: string[]; reload: () => Promise<void>; offline: boolean }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState<JournalCat | 'all'>('all'), [d, setD] = useState<Draft | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [confirm, setConfirm] = useState(false);
  const list = useMemo(() => searchEntries(entries, q, cat), [entries, q, cat]);
  const close = () => { setD(null); setErr(''); setConfirm(false); };
  async function run(fn: () => Promise<void>, what: string) { if (!supabase) return; setBusy(true); setErr(''); try { await fn(); await reload(); close(); } catch (e: any) { setErr(writeError(e, what)); } finally { setBusy(false); } }
  return (<div className="stack">
    {offline && <p className="note" role="status">You’re offline. Showing saved entries. Writing needs a connection.</p>}
    <button className="btn primary" disabled={offline} onClick={() => setD({ title: '', date: iso(new Date()), body: '', category: null, exercise: '', skillId: null, tagText: '' })}><Plus size={18} strokeWidth={1.5} /> New entry</button>
    <div className="row" style={{ position: 'relative' }}><Search size={16} strokeWidth={1.5} style={{ position: 'absolute', left: 12, color: 'var(--muted)' }} /><input className="in" style={{ paddingLeft: 36, width: '100%' }} type="search" aria-label="Search the journal" placeholder="Search title, text, tags" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="chips" role="group" aria-label="Category">{CATS.map(c => <button key={c.v} className="chipbtn" aria-pressed={cat === c.v} onClick={() => setCat(c.v)}>{c.t}</button>)}</div>
    {entries.length === 0 ? <div className="card"><p className="muted">Your journal is empty. Write about how training feels, what changed, what to try next. It is separate from workout notes.</p></div>
      : list.length === 0 ? <div className="card"><p className="muted">No entries match.</p></div>
      : list.map(e => <div key={e.id} className="card stack" style={{ padding: 12, gap: 6 }}><div className="row" style={{ gap: 8 }}><div className="grow" style={{ wordBreak: 'break-word' }}><b>{e.title}</b><span className="muted" style={{ fontSize: 12, display: 'block' }}>{fmtDateY(e.date)}{e.category ? ` · ${e.category[0].toUpperCase() + e.category.slice(1)}` : ''}</span></div>
          <button className="iconbtn" aria-label={`Edit ${e.title}`} disabled={offline} onClick={() => { setErr(''); setD({ ...e, tagText: e.tags.join(', ') }); }}><Pencil size={16} strokeWidth={1.5} /></button></div>
        {e.body && <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 14 }}>{e.body}</p>}
        {(e.exercise || e.skillId || e.tags.length > 0) && <div className="chips">{e.exercise && <span className="chip">Exercise: {e.exercise}</span>}{e.skillId && <span className="chip">Skill: {skills.find(k => k.id === e.skillId)?.name ?? 'removed skill'}</span>}{e.tags.map(t => <span key={t} className="chip">#{t}</span>)}</div>}</div>)}
    {d && <Sheet title={d.id ? 'Edit entry' : 'New entry'} onClose={close} busy={busy}>
      <Lbl id="jt">Title</Lbl><input id="jt" className="in" value={d.title ?? ''} onChange={e => setD({ ...d, title: e.target.value })} />
      <Lbl id="jd">Date</Lbl><input id="jd" className="in" type="date" value={d.date ?? ''} onChange={e => setD({ ...d, date: e.target.value })} />
      <Lbl id="jb">Entry</Lbl><textarea id="jb" className="input" style={{ minHeight: 140 }} value={d.body ?? ''} onChange={e => setD({ ...d, body: e.target.value })} />
      <Lbl id="jc">Category (optional)</Lbl><select id="jc" className="in" value={d.category ?? ''} onChange={e => setD({ ...d, category: (e.target.value || null) as JournalCat | null })}><option value="">None</option><option value="physique">Physique</option><option value="skill">Skill</option><option value="general">General</option></select>
      <Lbl id="je">Linked exercise (optional)</Lbl><input id="je" className="in" list="jx" value={d.exercise ?? ''} onChange={e => setD({ ...d, exercise: e.target.value })} /><datalist id="jx">{names.map(n => <option key={n} value={n} />)}</datalist>
      <Lbl id="jk">Linked skill (optional)</Lbl><select id="jk" className="in" value={d.skillId ?? ''} onChange={e => setD({ ...d, skillId: e.target.value || null })}><option value="">None</option>{skills.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
      <Lbl id="jg">Tags (optional, separated by commas)</Lbl><input id="jg" className="in" value={d.tagText ?? ''} onChange={e => setD({ ...d, tagText: e.target.value })} />
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={() => { if (!(d.title ?? '').trim()) { setErr('Give the entry a title.'); return; } if (!d.date) { setErr('Choose a date.'); return; }
        run(() => saveEntry(supabase!, { id: d.id, title: d.title!, date: d.date!, body: d.body ?? '', category: d.category ?? null, exercise: d.exercise ?? '', skillId: d.skillId ?? null, tags: parseTags(d.tagText ?? '') }), 'Saving the entry'); }}>{busy ? 'Saving…' : 'Save entry'}</button>
      {d.id && (confirm ? <button className="btn danger" disabled={busy} onClick={() => run(() => deleteEntry(supabase!, d.id!), 'Deleting the entry')}>Yes, delete this entry</button> : <button className="btn danger" onClick={() => setConfirm(true)}>Delete entry</button>)}</Sheet>}
  </div>);
}
