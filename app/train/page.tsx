'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Shell from '@/components/Shell';
import Link from 'next/link';
import { useApp } from '@/components/AppProvider';
import { supabase } from '@/lib/supabase';
import { Exercise } from '@/lib/workouts';
import { Active, Mode, PR, Prior, SessionPayload, buildPayload, clearActive, clearActiveCloud, endRest, fetchPrior, holdAlertDue, isoDate, markHoldAlerted,
  pushActive, readActive, readMode, startActive, writeActive, writeMode } from '@/lib/session';
import { alertUser, keepAwake, unlockAudio } from '@/lib/alerts';
import Prepare from '@/components/train/Prepare';
import ActiveWorkout from '@/components/train/Active';
import Done from '@/components/train/Done';

function Train() {
  const router = useRouter(); const q = useSearchParams();
  const { uid, workouts, defaults, saveSession } = useApp();
  const wid = q.get('w') ?? '', date = q.get('date') ?? '';
  const [a, setA] = useState<Active | null>(null); const aRef = useRef<Active | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [prior, setPrior] = useState<Record<string, Prior>>({});
  const [done, setDone] = useState<null | { p: SessionPayload; prs: PR[]; sync: 'synced' | 'pending'; error?: string }>(null);
  const [saving, setSaving] = useState(false);
  const workout = workouts.find(w => w.id === wid) ?? null;

  const apply = useCallback((f: (x: Active) => Active) => {
    if (!aRef.current) return; const n = f(aRef.current); aRef.current = n; setA(n); setNow(Date.now()); if (uid) writeActive(uid, n);   // setNow: redraw with a fresh clock so a just-started timer never shows stale time
  }, [uid]);
  useEffect(() => { const x = uid ? readActive(uid) : null; aRef.current = x; setA(x); setReady(true); }, [uid]);

  // previous performance for the exercises on screen (cached on the device for offline use)
  const list = (a ? a.exercises : workout?.exercises ?? []).map(e => ({ name: e.name, type: e.type })); const namesKey = JSON.stringify(list);
  useEffect(() => { if (supabase && uid && list.length) fetchPrior(supabase, uid, list).then(setPrior); }, [uid, namesKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  // clock: only used to REDRAW. All values come from timestamps.
  const live = !!a && !done;
  useEffect(() => { if (!live) return; const t = setInterval(() => setNow(Date.now()), 250); const v = () => setNow(Date.now()); document.addEventListener('visibilitychange', v); return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); }; }, [live]);
  useEffect(() => {        // rest finished (alert only if it just ended) and hold target reached (alert once, never auto-stop)
    const x = aRef.current; if (!x || done) return;
    if (x.rest && x.rest.endsAt !== null && now >= x.rest.endsAt) { if (now - x.rest.endsAt < 3000) alertUser('rest'); apply(endRest); }
    if (holdAlertDue(x, now)) { alertUser('hold'); apply(markHoldAlerted); }
  }, [now, done, apply]);
  useEffect(() => { if (!live) return; let off: (() => void) | undefined; keepAwake().then(f => { off = f; }); return () => off?.(); }, [live]);

  // best-effort copy of the active session in the cloud (lets another device resume). The device copy is the one that matters.
  useEffect(() => { if (!a || !supabase || done) return; const t = setTimeout(() => { pushActive(supabase!, a).catch(() => {}); }, 3000); return () => clearTimeout(t); }, [a, done]);

  async function finish(status: 'completed' | 'partial' | 'cancelled') {
    const x = aRef.current; if (!x || saving) return; setSaving(true);
    const p = buildPayload(x, status, Date.now());
    try { const r = await saveSession(p); setDone({ p, prs: r.prs, sync: r.sync }); }
    catch (e: any) { setDone({ p, prs: [], sync: 'pending', error: e?.message || 'Couldn’t save to your account.' }); }
    clearActive(uid); aRef.current = null; setA(null);                       // the finished record is safe in the outbox/cloud first
    if (supabase) clearActiveCloud(supabase).catch(() => {});
    setSaving(false);
  }
  function discard() { clearActive(uid); aRef.current = null; setA(null); if (supabase) clearActiveCloud(supabase).catch(() => {}); router.replace('/'); }

  if (!ready) return null;
  if (done) return <Done {...done} />;
  if (a) return <ActiveWorkout a={a} apply={apply} now={now} defaults={defaults} prior={prior} onFinish={finish} onDiscard={discard} onHome={() => router.push('/')} />;
  if (!workout) return <Shell><h1>Workout not found</h1><p className="muted sec">It may have been deleted.</p><Link className="btn sec" href="/">Back to Home</Link></Shell>;
  if (workout.exercises.length === 0) return <Shell><h1>Setup required</h1><p className="muted sec">“{workout.name}” has no exercises yet.</p><Link className="btn primary sec" href={`/workout?id=${workout.id}`}>Set up workout</Link></Shell>;
  const scheduled = date && date === isoDate();
  const recent = Array.from(new Map(workouts.flatMap(w => w.exercises).map(e => [e.name.toLowerCase(), e] as const)).values()).slice(0, 8);
  return <Prepare title={workout.name} when={scheduled ? 'Today’s workout' : 'Unscheduled workout'} initial={workout.exercises} recent={recent} defaults={defaults} prior={prior} mode0={readMode()}
    onBack={() => router.back()}
    onStart={(ex: Exercise[], mode: Mode) => { unlockAudio(); writeMode(mode); const n = startActive(ex, { name: workout.name, workoutId: workout.id, scheduledDate: scheduled ? date : null, mode }, Date.now()); aRef.current = n; setA(n); writeActive(uid, n); setNow(Date.now()); }} />;
}
export default function Page() { return <Suspense fallback={null}><Train /></Suspense>; }
