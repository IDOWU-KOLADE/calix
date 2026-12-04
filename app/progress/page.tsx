'use client';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Shell from '@/components/Shell';
import SessionDetail from '@/components/history/SessionDetail';
import Overview from '@/components/progress/Overview';
import { Physique, Skills } from '@/components/progress/Subjects';
import Records from '@/components/progress/Records';
import Consistency from '@/components/progress/Consistency';
import Journal from '@/components/progress/Journal';
import Body from '@/components/progress/Body';
import { useRemote } from '@/components/progress/useRemote';
import { useApp } from '@/components/AppProvider';
import { useSkills } from '@/components/SkillsProvider';
import { useTraining } from '@/lib/training';
import { fetchJournal, fetchMeasures, fetchMilestones, fetchRecords } from '@/lib/tables';

const TABS = [['overview', 'Overview'], ['physique', 'Physique'], ['skills', 'Skills'], ['records', 'Records'], ['consistency', 'Consistency'], ['journal', 'Journal'], ['body', 'Body']] as const;
type Tab = typeof TABS[number][0];
function Progress() {
  const q = useSearchParams().get('tab'); const [tab, setTabState] = useState<Tab>(TABS.some(t => t[0] === q) ? (q as Tab) : 'overview');
  const setTab = (t: string) => { setTabState(t as Tab); try { window.history.replaceState(null, '', `?tab=${t}`); } catch {} };
  const { uid } = useApp(); const { data: sk } = useSkills();
  const tr = useTraining(uid);
  const rec = useRemote(uid, 'records', fetchRecords), ms = useRemote(uid, 'milestones', fetchMilestones), jr = useRemote(uid, 'journal', fetchJournal), bd = useRemote(uid, 'body', fetchMeasures);
  const [openId, setOpenId] = useState<string | null>(null);
  const names = useMemo(() => [...new Set((tr.data?.sessions ?? []).flatMap(s => s.exercises.map(e => e.name)))].sort(), [tr.data]);
  const open = openId ? tr.data?.sessions.find(s => s.id === openId) ?? null : null;
  const reloadAll = async () => { await Promise.all([tr.reload(), rec.reload()]); };
  const state = (r: { loading: boolean; error: string; data: unknown; reload: () => Promise<void> }) => r.error && !r.data ? <div className="card stack"><p className="err" role="alert">{r.error}</p><button className="btn" onClick={() => r.reload()}>Try again</button></div> : r.loading && !r.data ? <p className="muted" role="status">Loading…</p> : null;
  const trainState = tr.status === 'error' && !tr.data ? <div className="card stack"><p className="err" role="alert">{tr.error}</p><button className="btn" onClick={tr.reload}>Try again</button></div> : !tr.data ? <p className="muted" role="status">Loading your training…</p> : null;
  const body = () => {
    if (tab === 'journal') return state(jr) ?? <Journal entries={jr.data!} skills={sk.skills} names={names} reload={jr.reload} offline={jr.offline} />;
    if (tab === 'body') return state(bd) ?? <Body rows={bd.data!} reload={bd.reload} offline={bd.offline} />;
    if (trainState) return trainState;
    const d = tr.data!;
    if (tab === 'overview') return <Overview sessions={d.sessions} dated={d.dated} records={rec.data} milestones={ms.data} go={setTab} />;
    if (tab === 'consistency') return <Consistency sessions={d.sessions} dated={d.dated} />;
    if (tab === 'physique') return <Physique sessions={d.sessions} records={rec.data ?? []} openSession={setOpenId} />;
    if (tab === 'skills') return <Skills sessions={d.sessions} skills={sk.skills} records={rec.data ?? []} milestones={ms.data ?? []} openSession={setOpenId} />;
    return state(rec) ?? state(ms) ?? <Records uid={uid} records={rec.data!} milestones={ms.data ?? []} skills={sk.skills} reload={async () => { await Promise.all([rec.reload(), ms.reload()]); }} offline={rec.offline || ms.offline} />;
  };
  return (<Shell>
    <h1>Progress</h1>
    <div className="tabs sec" role="tablist" aria-label="Progress sections">{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className="tabbtn" onClick={() => setTab(k)}>{t}</button>)}</div>
    {tr.status === 'offline' && tr.data && <p className="note" role="status">You’re offline. Showing the training saved on this device.</p>}
    <div className="sec" style={{ marginTop: 16 }}>{body()}</div>
    {open && <SessionDetail key={open.id} s={open} onClose={() => setOpenId(null)} onSaved={reloadAll} />}
  </Shell>);
}
export default function Page() { return <Suspense fallback={null}><Progress /></Suspense>; }
