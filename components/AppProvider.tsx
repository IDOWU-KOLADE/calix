'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, configured } from '@/lib/supabase';
import { WeeklyRoutine, Theme, applyTheme, readCache, writeCache, clearCache, readLegacy, clearLegacy } from '@/lib/routine';
import { fetchRoutine, pushRoutine, fetchProfile, saveTheme, fetchAudio, saveAudio, fetchExtras, saveDisplayName, saveTimezone, saveRestDefaults, clampRest } from '@/lib/repo';
import { readAlertPrefs, writeAlertPrefs, cleanPrefs, onAlertPrefsChange, DEFAULT_PREFS } from '@/lib/alerts';
import { upperName, Workout, WkCache, fetchWorkouts, pushWorkout, removeWorkout, readWk, writeWk, clearWk, isNetworkError } from '@/lib/workouts';
import { SessionPayload, PR, WeekMap, Snapshot, isoDate, weekStart, addDays, materialize, fetchWeek, fetchSnapshot, pushSession, readOutbox, writeOutbox, readFailed, writeFailed, readSched, writeSched, readActive, clearSessionDeviceData } from '@/lib/session';
import { readAvatar, writeAvatar, clearAvatar, fetchAvatarPath, uploadAvatar, downloadAvatar, deleteAvatarObject, setAvatarPath, blobToDataUrl, friendlyStorageError } from '@/lib/avatar';
import { Units } from '@/lib/stats';
import { readUnits, writeUnits, fetchUnits, saveUnits, clearTableCaches } from '@/lib/tables';
import { clearTrainCache } from '@/lib/training';
import { resolveRoutine } from '@/lib/blocks';
import { readActive } from '@/lib/session';
import AuthScreen from './AuthScreen';
import { Brand } from './Shell';

type Status = 'loading' | 'unconfigured' | 'signedOut' | 'recovery' | 'loadingData' | 'ready' | 'error';
type SaveResult = { ok: boolean; sync: 'synced' | 'pending'; error?: string };
type Ctx = { displayName: string; setDisplayName: (n: string) => Promise<void>; setRestDefaults: (sets: number, exercise: number) => void; units: Units; setUnits: (u: Units) => void; avatarUrl: string | null; avatarLoading: boolean; saveAvatar: (b: Blob) => Promise<void>; removeAvatar: () => Promise<void>; uid: string; week: WeekMap; snapshot: Snapshot | null; refreshWeek: () => Promise<void>; saveSession: (p: SessionPayload) => Promise<{ sync: 'synced' | 'pending'; prs: PR[] }>;
  workouts: Workout[]; defaults: { set: number; exercise: number }; syncIssue: string;
  saveWorkout: (w: Workout) => Promise<SaveResult>; deleteWorkout: (id: string) => Promise<SaveResult>;
  email: string; routine: WeeklyRoutine | null; sync: 'synced' | 'pending'; theme: Theme;
  saveRoutine: (r: WeeklyRoutine) => Promise<'synced' | 'pending'>; retrySync: () => Promise<void>;
  setTheme: (t: Theme) => void; signOut: () => Promise<void> };
const C = createContext<Ctx | null>(null);
export const useApp = () => { const v = useContext(C); if (!v) throw new Error('useApp outside provider'); return v; };
const msg = (e: unknown) => (e as any)?.message || 'Could not reach the server.';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>(configured ? 'loading' : 'unconfigured');
  const [session, setSession] = useState<Session | null>(null);
  const [routineRaw, setRoutine] = useState<WeeklyRoutine | null>(null);
  const [legacy, setLegacy] = useState<WeeklyRoutine | null>(null);
  const [sync, setSync] = useState<'synced' | 'pending'>('synced');
  const [theme, setThemeState] = useState<Theme>('dark');
  const [units, setUnitsState] = useState<Units>('metric');
  const [err, setErr] = useState(''); const [reload, setReload] = useState(0);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const routine = useMemo(() => resolveRoutine(routineRaw, workouts), [routineRaw, workouts]);      // names always come from the CURRENT workout blocks, in UPPERCASE
  const [wkPending, setWkPending] = useState(false);
  const [defaults, setDefaults] = useState({ set: 90, exercise: 120 });
  const [displayName, setDisplayNameState] = useState('');
  const [syncIssue, setSyncIssue] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null); const [avatarLoading, setAvatarLoading] = useState(false); const avatarPath = useRef<string | null>(null);
  const [week, setWeek] = useState<WeekMap>({}); const [snapshot, setSnapshot] = useState<Snapshot | null>(null); const [outboxN, setOutboxN] = useState(0);
  const wk = useRef<WkCache>({ workouts: [], pending: [], deleted: [] });
  const uidRef = useRef<string | undefined>(undefined);
  const recovery = useRef(false);
  const uid = session?.user.id; uidRef.current = uid;
  const commit = (c: WkCache) => { wk.current = c; setWorkouts(c.workouts); setWkPending(c.pending.length + c.deleted.length > 0); if (uidRef.current) writeWk(uidRef.current, c); };
  // Push queued workout changes. Network failure stops the queue (retry later); a server rejection drops that item and reports it.
  async function flushWk(db: typeof supabase & object) {
    for (const id of [...wk.current.deleted]) {
      try { await removeWorkout(db, id); } catch (e) { if (isNetworkError(e)) throw e; }
      commit({ ...wk.current, deleted: wk.current.deleted.filter(x => x !== id) });
    }
    for (const id of [...wk.current.pending]) {
      const w = wk.current.workouts.find(x => x.id === id);
      try { if (w) await pushWorkout(db, w); } catch (e) { if (isNetworkError(e)) throw e; setSyncIssue(`“${w?.name}” couldn’t be saved: ${msg(e)}`); }
      commit({ ...wk.current, pending: wk.current.pending.filter(x => x !== id) });
    }
  }

  // Finished workouts wait here until the cloud confirms them. Network failure stops the queue; a server rejection moves that workout to a
  // separate 'failed' list on the device (never silently dropped) and reports it.
  async function flushOutbox(db: typeof supabase & object) {
    const u = uidRef.current; if (!u) return;
    for (const p of [...readOutbox(u)]) {
      try { await pushSession(db, p); }
      catch (e) { if (isNetworkError(e)) throw e; writeFailed(u, [...readFailed(u), p]); setSyncIssue(`A finished workout (“${p.name}”) couldn’t be saved: ${msg(e)}`); }
      writeOutbox(u, readOutbox(u).filter(x => x.client_id !== p.client_id)); setOutboxN(readOutbox(u).length);
    }
  }
  // Dated sessions are created lazily (only up to today), past unfinished days become Skipped, then this week's real data is read.
  async function loadWeek(db: typeof supabase & object, u: string) {
    const now = new Date(), from = weekStart(now), weekOf = isoDate(from);
    try { await materialize(db, isoDate(now)); } catch { /* best effort: reading still works */ }
    const [w, snap] = await Promise.all([fetchWeek(db, weekOf, isoDate(addDays(from, 6))), fetchSnapshot(db, from)]);
    setWeek(w); setSnapshot(snap); writeSched(u, { week: w, snapshot: snap, weekOf });
  }
  const refreshWeek = useCallback(async () => { if (supabase && uidRef.current) { try { await loadWeek(supabase, uidRef.current); } catch {} } }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setStatus('signedOut'); });
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') { recovery.current = true; setStatus('recovery'); }
      setSession(s);
      if (!s) { setRoutine(null); setLegacy(null); setAvatarUrl(null); avatarPath.current = null; setStatus('signedOut'); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !uid || recovery.current) return;
    let dead = false; const db = supabase;
    (async () => {
      setStatus('loadingData');
      const c = readCache(uid);
      const ac = readAvatar(uid); if (ac) { setAvatarUrl(ac.dataUrl); avatarPath.current = ac.path; }      // show the saved picture instantly, then confirm with the cloud
      try { const rd = JSON.parse(localStorage.getItem(`calix:rest:${uid}`) || 'null'); if (rd && typeof rd.set === 'number' && typeof rd.exercise === 'number') setDefaults({ set: clampRest(rd.set), exercise: clampRest(rd.exercise) }); } catch {}
      const wc = readWk(uid); wk.current = wc ?? { workouts: [], pending: [], deleted: [] }; commit(wk.current);
      setOutboxN(readOutbox(uid).length); const sc = readSched(uid); if (sc && sc.weekOf === isoDate(weekStart())) { setWeek(sc.week); setSnapshot(sc.snapshot); }
      try {
        if (c?.pending) { await pushRoutine(db, pushable(c.routine), pushOpts()); writeCache(uid, { routine: c.routine, pending: false }); }
        await flushWk(db);
        await flushOutbox(db);
        const [cloud, prof, cloudWk] = await Promise.all([fetchRoutine(db), fetchProfile(db, uid), fetchWorkouts(db)]);
        if (dead) return;
        commit({ workouts: cloudWk, pending: [], deleted: [] });
        if (prof) applyRest(db, uid, prof.rest_between_sets, prof.rest_between_exercises);
        setRoutine(cloud); setSync('synced');
        if (cloud) { try { await loadWeek(db, uid); } catch { /* keep the device copy */ } }
        if (cloud) writeCache(uid, { routine: cloud, pending: false });
        else if (readLegacy() && !localStorage.getItem('calix:legacy-dismissed:' + uid)) setLegacy(readLegacy());
        if (prof) { setThemeState(prof.theme); applyTheme(prof.theme); }
        setStatus('ready');
        void syncAvatar(db, uid); void syncAudio(db, uid); void syncUnits(db, uid); void syncExtras(db, uid);
      } catch (e) {
        if (dead) return;
        if (c || wc) { if (c) setRoutine(c.routine); setSync('pending'); setStatus('ready'); }   // offline: open from the device cache
        else { setErr(msg(e)); setStatus('error'); }
      }
    })();
    return () => { dead = true; };
  }, [uid, reload]);

  // Workout defaults (rest between sets / exercises). Device copy first (so they work offline), account copy follows you across devices.
  // A change made offline stays marked "dirty" and is pushed on the next load instead of being overwritten by the account copy.
  const restKey = (u: string) => `calix:rest:${u}`, restDirty = (u: string) => `calix:rest-dirty:${u}`;
  function applyRest(db: typeof supabase & object, u: string, cloudSet: number, cloudEx: number) {
    let v = { set: cloudSet, exercise: cloudEx };
    try {
      const dev = JSON.parse(localStorage.getItem(restKey(u)) || 'null');
      if (localStorage.getItem(restDirty(u)) && dev && typeof dev.set === 'number' && typeof dev.exercise === 'number') {
        v = { set: clampRest(dev.set), exercise: clampRest(dev.exercise) };
        saveRestDefaults(db, u, v.set, v.exercise).then(() => { try { localStorage.removeItem(restDirty(u)); } catch {} }).catch(() => {});
      } else localStorage.setItem(restKey(u), JSON.stringify(v));
    } catch {}
    setDefaults(v);
  }
  const setRestDefaults = (sets: number, exercise: number) => {
    if (!uid) return; const v = { set: clampRest(sets), exercise: clampRest(exercise) }; setDefaults(v);
    try { localStorage.setItem(restKey(uid), JSON.stringify(v)); localStorage.setItem(restDirty(uid), '1'); } catch {}
    if (supabase) { const u = uid; saveRestDefaults(supabase, u, v.set, v.exercise).then(() => { try { localStorage.removeItem(restDirty(u)); } catch {} }).catch(() => {}); }
  };
  // Display name and time zone. The time zone comes from this device (reminders are sent in YOUR local time) and is only written when it changed.
  async function syncExtras(db: typeof supabase & object, u: string) {
    try {
      const x = await fetchExtras(db, u); if (!x || uidRef.current !== u) return;
      setDisplayNameState(x.displayName);
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && tz !== x.timezone) await saveTimezone(db, u, tz);
    } catch { /* offline: try again next load */ }
  }
  const setDisplayName = async (n: string) => {
    if (!supabase || !uid) throw new Error('Not signed in.');
    await saveDisplayName(supabase, uid, n); setDisplayNameState(n.trim().slice(0, 40));
  };

  // Audio settings: the device copy (calix:alerts) is what alerts read, so they work offline. The account copy follows you across devices.
  // A change made while offline stays marked "dirty" and is pushed later instead of being overwritten by the account copy.
  const dirtyKey = (u: string) => `calix:audio-dirty:${u}`;
  async function pushAudio(db: typeof supabase & object, u: string) {
    try { await saveAudio(db, u, readAlertPrefs()); localStorage.removeItem(dirtyKey(u)); } catch { /* stays dirty, retried on next change or login */ }
  }
  async function syncAudio(db: typeof supabase & object, u: string) {
    try {
      const cloud = await fetchAudio(db, u); if (cloud === undefined || uidRef.current !== u) return;
      if (localStorage.getItem(dirtyKey(u))) { await pushAudio(db, u); return; }
      if (cloud) { writeAlertPrefs(cleanPrefs(cloud), true); return; }
      if (JSON.stringify(readAlertPrefs()) !== JSON.stringify(DEFAULT_PREFS)) await pushAudio(db, u);   // keep a device-only setting from before accounts synced it
    } catch {}
  }
  useEffect(() => {
    if (!supabase || !uid) return; const db = supabase, u = uid; let t: ReturnType<typeof setTimeout> | undefined;
    const off = onAlertPrefsChange(() => { try { localStorage.setItem(dirtyKey(u), '1'); } catch {} clearTimeout(t); t = setTimeout(() => { void pushAudio(db, u); }, 700); });
    return () => { off(); clearTimeout(t); };
  }, [uid]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Units (metric/imperial) display preference: account copy in profiles.unit_system, device copy for offline.
  async function syncUnits(db: typeof supabase & object, u: string) { try { const v = await fetchUnits(db, u); if (v && uidRef.current === u) { setUnitsState(v); writeUnits(v); } } catch {} }
  const setUnits = (v: Units) => { setUnitsState(v); writeUnits(v); if (supabase && uid) saveUnits(supabase, uid, v).catch(() => {}); };
  useEffect(() => { setUnitsState(readUnits()); }, []);

  // today + the dates of any workout in progress on THIS device: the server must never refresh a day that is running
  const pushOpts = () => { const a = uidRef.current ? readActive(uidRef.current) : null; return { today: isoDate(), locked: a?.scheduledDate ? [a.scheduledDate] : [] }; };
  const pushable = (r: WeeklyRoutine) => resolveRoutine(r, wk.current.workouts) ?? r;
  const saveRoutine = useCallback(async (r: WeeklyRoutine) => {
    if (!supabase || !uid) return 'pending' as const;
    setRoutine(r); writeCache(uid, { routine: r, pending: true });          // device first, so nothing is lost
    try { await pushRoutine(supabase, r, pushOpts()); writeCache(uid, { routine: r, pending: false }); setSync('synced'); void refreshWeek(); window.dispatchEvent(new Event('calix:schedule-changed')); return 'synced' as const; }
    catch (e) { setSync('pending'); if (!isNetworkError(e)) setSyncIssue(e instanceof Error ? e.message : 'Could not save the weekly structure.'); return 'pending' as const; }
  }, [uid]);
  const retrySync = useCallback(async () => {
    if (!supabase || !uid) return; const c = readCache(uid);
    try {
      if (c?.pending) { await pushRoutine(supabase, pushable(c.routine), pushOpts()); writeCache(uid, { routine: c.routine, pending: false }); }
      await flushWk(supabase); await flushOutbox(supabase); setSync('synced'); await loadWeek(supabase, uid);
    } catch { setSync('pending'); }
  }, [uid]);
  useEffect(() => { const h = () => { retrySync(); }; window.addEventListener('online', h); return () => window.removeEventListener('online', h); }, [retrySync]);

  const renameInRoutine = (from: string, to: string | null) => {
    if (!uid) return; const c = readCache(uid); if (!c) return;
    const r = c.routine.map(d => d.kind === 'workout' && d.name.toLowerCase() === from.toLowerCase() ? (to ? { kind: 'workout' as const, name: to } : { kind: 'rest' as const }) : d);
    writeCache(uid, { ...c, routine: r }); setRoutine(r);
  };
  const saveWorkout = async (w0: Workout): Promise<SaveResult> => {
    const w: Workout = { ...w0, name: upperName(w0.name) };                 // workout names are always UPPERCASE
    if (!supabase || !uid) return { ok: false, sync: 'pending', error: 'Not signed in.' };
    const prev = wk.current, old = prev.workouts.find(x => x.id === w.id);
    if (prev.workouts.some(x => x.id !== w.id && x.name.toLowerCase() === w.name.toLowerCase())) return { ok: false, sync: 'synced', error: 'You already have a workout with that name.' };
    commit({ ...prev, workouts: old ? prev.workouts.map(x => x.id === w.id ? w : x) : [...prev.workouts, w], pending: [...new Set([...prev.pending, w.id])] });
    if (old && old.name.toLowerCase() !== w.name.toLowerCase()) renameInRoutine(old.name, w.name);
    try { await pushWorkout(supabase, w); commit({ ...wk.current, pending: wk.current.pending.filter(x => x !== w.id) }); void refreshWeek(); window.dispatchEvent(new Event('calix:schedule-changed')); return { ok: true, sync: 'synced' }; }
    catch (e) {
      if (isNetworkError(e)) { setSync('pending'); return { ok: true, sync: 'pending' }; }
      commit(prev); if (old && old.name.toLowerCase() !== w.name.toLowerCase()) renameInRoutine(w.name, old.name);   // server rejected: roll back
      return { ok: false, sync: 'synced', error: msg(e) };
    }
  };
  const deleteWorkout = async (id: string): Promise<SaveResult> => {
    if (!supabase || !uid) return { ok: false, sync: 'pending', error: 'Not signed in.' };
    const old = wk.current.workouts.find(x => x.id === id); if (!old) return { ok: true, sync: 'synced' };
    commit({ workouts: wk.current.workouts.filter(x => x.id !== id), pending: wk.current.pending.filter(x => x !== id), deleted: [...wk.current.deleted, id] });
    renameInRoutine(old.name, null);
    try { await removeWorkout(supabase, id); commit({ ...wk.current, deleted: wk.current.deleted.filter(x => x !== id) }); void refreshWeek(); window.dispatchEvent(new Event('calix:schedule-changed')); return { ok: true, sync: 'synced' }; }
    catch (e) { if (isNetworkError(e)) { setSync('pending'); return { ok: true, sync: 'pending' }; } setSyncIssue(msg(e)); return { ok: false, sync: 'synced', error: msg(e) }; }
  };
  const saveSession = async (p: SessionPayload): Promise<{ sync: 'synced' | 'pending'; prs: PR[] }> => {
    if (!supabase || !uid) return { sync: 'pending', prs: [] };
    writeOutbox(uid, [...readOutbox(uid).filter(x => x.client_id !== p.client_id), p]); setOutboxN(readOutbox(uid).length);   // device first, so a finished workout is never lost
    try { const r = await pushSession(supabase, p); writeOutbox(uid, readOutbox(uid).filter(x => x.client_id !== p.client_id)); setOutboxN(readOutbox(uid).length); await refreshWeek(); return { sync: 'synced', prs: r.prs }; }
    catch (e) { if (isNetworkError(e)) { setSync('pending'); return { sync: 'pending', prs: [] }; }
      writeOutbox(uid, readOutbox(uid).filter(x => x.client_id !== p.client_id)); writeFailed(uid, [...readFailed(uid), p]); setOutboxN(readOutbox(uid).length); setSyncIssue(`Your workout couldn’t be saved: ${msg(e)}`); throw e; }
  };
  // Profile picture: the cloud (profiles.avatar_path + private Storage file) is the truth; the device keeps a copy for instant/offline display.
  async function syncAvatar(db: typeof supabase & object, u: string) {
    const path = await fetchAvatarPath(db, u); if (path === undefined || uidRef.current !== u) return;   // undefined: not readable (migration not run) -> leave as is
    avatarPath.current = path;
    if (!path) { clearAvatar(u); setAvatarUrl(null); return; }
    const ac = readAvatar(u); if (ac?.path === path) { setAvatarUrl(ac.dataUrl); return; }
    setAvatarLoading(true);
    try { const d = await downloadAvatar(db, path); if (uidRef.current !== u) return; writeAvatar(u, { path, dataUrl: d }); setAvatarUrl(d); }
    catch { /* keep any cached picture, otherwise the default avatar shows */ }
    finally { setAvatarLoading(false); }
  }
  const saveAvatar = async (blob: Blob) => {
    if (!supabase || !uid) throw new Error('Not signed in.');
    const old = avatarPath.current; let path: string | null = null;
    try {
      path = await uploadAvatar(supabase, uid, blob);
      try { await setAvatarPath(supabase, uid, path); } catch (e) { void deleteAvatarObject(supabase, path).catch(() => {}); throw e; }   // never leave a stray file behind
    } catch (e) { throw new Error(friendlyStorageError(e)); }
    const dataUrl = await blobToDataUrl(blob);
    avatarPath.current = path; writeAvatar(uid, { path, dataUrl }); setAvatarUrl(dataUrl);           // Home and Profile update at once
    if (old && old !== path) void deleteAvatarObject(supabase, old).catch(() => {});                    // best effort: the new picture is already saved
  };
  const removeAvatar = async () => {
    if (!supabase || !uid) throw new Error('Not signed in.');
    const old = avatarPath.current;
    try { await setAvatarPath(supabase, uid, null); } catch (e) { throw new Error(friendlyStorageError(e)); }
    avatarPath.current = null; clearAvatar(uid); setAvatarUrl(null);
    if (old) void deleteAvatarObject(supabase, old).catch(() => {});
  };
  const setTheme = (t: Theme) => { setThemeState(t); applyTheme(t); if (supabase && uid) saveTheme(supabase, uid, t).catch(() => {}); };
  const signOut = async () => { if (uid) { clearAvatar(uid); clearTrainCache(uid); clearTableCaches(uid); for (const k of ['eff', 'ms-dismissed']) { try { localStorage.removeItem(`calix:${k}:${uid}`); } catch {} } } if (uid && !readCache(uid)?.pending && !wk.current.pending.length && !wk.current.deleted.length && !readOutbox(uid).length && !readFailed(uid).length && !readActive(uid)) { clearCache(uid); clearWk(uid); clearSessionDeviceData(uid); } await supabase?.auth.signOut(); };

  async function importLegacy() {
    if (!legacy) return; const r = legacy;
    const res = await saveRoutine(r);               // cache is written first, so the routine is safe even if the network fails
    if (res === 'synced' && supabase) { const back = await fetchRoutine(supabase); if (JSON.stringify(back) !== JSON.stringify(r)) { setErr('Import could not be verified. Your device copy was kept.'); return; } }
    clearLegacy(); setLegacy(null);
  }
  const wrap = (c: React.ReactNode) => <main className="shell"><Brand /><div className="sec">{c}</div></main>;
  if (status === 'unconfigured') return wrap(<div className="card"><h2>Setup needed</h2><p className="muted" style={{ marginTop: 6 }}>
    This copy of CALIX isn’t connected to a database. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see README) and rebuild.</p></div>);
  if (status === 'loading' || status === 'loadingData') return wrap(<p className="muted" role="status">Loading your training…</p>);
  if (status === 'signedOut') return <AuthScreen />;
  if (status === 'recovery') return <AuthScreen recovery />;
  if (status === 'error') return wrap(<div className="card stack"><h2>Couldn’t load your data</h2><p className="muted">{err}</p>
    <button className="btn" onClick={() => setReload(n => n + 1)}>Try again</button><button className="btn" onClick={signOut}>Log out</button></div>);
  if (legacy) return wrap(<div className="card stack"><h2>Import your routine?</h2>
    <p className="muted">We found a weekly routine saved on this device from before accounts existed. Import it into {session?.user.email}?</p>
    {err && <p role="alert" style={{ color: '#E5584F' }}>{err}</p>}
    <button className="btn primary" onClick={importLegacy}>Import routine</button>
    <button className="btn" onClick={() => { localStorage.setItem('calix:legacy-dismissed:' + uid, '1'); setLegacy(null); }}>Start fresh</button></div>);
  return <C.Provider value={{ displayName, setDisplayName, setRestDefaults, units, setUnits, avatarUrl, avatarLoading, saveAvatar, removeAvatar, uid: uid ?? '', week, snapshot, refreshWeek, saveSession, workouts, defaults, syncIssue, saveWorkout, deleteWorkout, email: session?.user.email ?? '', routine, sync: sync === 'pending' || wkPending || outboxN > 0 ? 'pending' : 'synced', theme, saveRoutine, retrySync, setTheme, signOut }}>{children}</C.Provider>;
}
