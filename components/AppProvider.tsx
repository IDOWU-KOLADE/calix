'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, configured } from '@/lib/supabase';
import { WeeklyRoutine, Theme, applyTheme, readCache, writeCache, clearCache, readLegacy, clearLegacy } from '@/lib/routine';
import { fetchRoutine, pushRoutine, fetchProfile, saveTheme } from '@/lib/repo';
import AuthScreen from './AuthScreen';
import { Brand } from './Shell';

type Status = 'loading' | 'unconfigured' | 'signedOut' | 'recovery' | 'loadingData' | 'ready' | 'error';
type Ctx = { email: string; routine: WeeklyRoutine | null; sync: 'synced' | 'pending'; theme: Theme;
  saveRoutine: (r: WeeklyRoutine) => Promise<'synced' | 'pending'>; retrySync: () => Promise<void>;
  setTheme: (t: Theme) => void; signOut: () => Promise<void> };
const C = createContext<Ctx | null>(null);
export const useApp = () => { const v = useContext(C); if (!v) throw new Error('useApp outside provider'); return v; };
const msg = (e: unknown) => (e as any)?.message || 'Could not reach the server.';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>(configured ? 'loading' : 'unconfigured');
  const [session, setSession] = useState<Session | null>(null);
  const [routine, setRoutine] = useState<WeeklyRoutine | null>(null);
  const [legacy, setLegacy] = useState<WeeklyRoutine | null>(null);
  const [sync, setSync] = useState<'synced' | 'pending'>('synced');
  const [theme, setThemeState] = useState<Theme>('dark');
  const [err, setErr] = useState(''); const [reload, setReload] = useState(0);
  const recovery = useRef(false);
  const uid = session?.user.id;

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setStatus('signedOut'); });
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') { recovery.current = true; setStatus('recovery'); }
      setSession(s);
      if (!s) { setRoutine(null); setLegacy(null); setStatus('signedOut'); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !uid || recovery.current) return;
    let dead = false; const db = supabase;
    (async () => {
      setStatus('loadingData');
      const c = readCache(uid);
      try {
        if (c?.pending) { await pushRoutine(db, c.routine); writeCache(uid, { routine: c.routine, pending: false }); }
        const [cloud, prof] = await Promise.all([fetchRoutine(db), fetchProfile(db, uid)]);
        if (dead) return;
        setRoutine(cloud); setSync('synced');
        if (cloud) writeCache(uid, { routine: cloud, pending: false });
        else if (readLegacy() && !localStorage.getItem('calix:legacy-dismissed:' + uid)) setLegacy(readLegacy());
        if (prof) { setThemeState(prof.theme); applyTheme(prof.theme); }
        setStatus('ready');
      } catch (e) {
        if (dead) return;
        if (c) { setRoutine(c.routine); setSync('pending'); setStatus('ready'); }   // offline: open from the device cache
        else { setErr(msg(e)); setStatus('error'); }
      }
    })();
    return () => { dead = true; };
  }, [uid, reload]);

  const saveRoutine = useCallback(async (r: WeeklyRoutine) => {
    if (!supabase || !uid) return 'pending' as const;
    setRoutine(r); writeCache(uid, { routine: r, pending: true });          // device first, so nothing is lost
    try { await pushRoutine(supabase, r); writeCache(uid, { routine: r, pending: false }); setSync('synced'); return 'synced' as const; }
    catch { setSync('pending'); return 'pending' as const; }
  }, [uid]);
  const retrySync = useCallback(async () => {
    if (!supabase || !uid) return; const c = readCache(uid); if (!c?.pending) { setSync('synced'); return; }
    try { await pushRoutine(supabase, c.routine); writeCache(uid, { routine: c.routine, pending: false }); setSync('synced'); } catch { setSync('pending'); }
  }, [uid]);
  useEffect(() => { const h = () => { retrySync(); }; window.addEventListener('online', h); return () => window.removeEventListener('online', h); }, [retrySync]);

  const setTheme = (t: Theme) => { setThemeState(t); applyTheme(t); if (supabase && uid) saveTheme(supabase, uid, t).catch(() => {}); };
  const signOut = async () => { if (uid && !readCache(uid)?.pending) clearCache(uid); await supabase?.auth.signOut(); };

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
  return <C.Provider value={{ email: session?.user.email ?? '', routine, sync, theme, saveRoutine, retrySync, setTheme, signOut }}>{children}</C.Provider>;
}
