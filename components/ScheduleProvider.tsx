'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useApp } from './AppProvider';
import { useSkills } from './SkillsProvider';
import { supabase } from '@/lib/supabase';
import { Slot, fetchScheduleWeek } from '@/lib/schedule';
import { isoDate, weekStart } from '@/lib/session';

// This week as it REALLY is (saved sessions + one-time moves + the weekly routine), for both systems. Home reads it so a moved session shows on its new day.
// If the server can't answer (offline, or migration 007 not run yet) the value stays null and Home falls back to its previous behaviour.
type Eff = { physique: Slot[] | null; skill: Slot[] | null };
const C = createContext<{ eff: Eff; refresh: () => Promise<void> } | null>(null);
export const useSchedule = () => { const c = useContext(C); if (!c) throw new Error('useSchedule outside ScheduleProvider'); return c; };
const key = (uid: string) => `calix:eff:${uid}`;
export function ScheduleProvider({ children }: { children: React.ReactNode }) {
  const { uid, week } = useApp(); const { week: skWeek } = useSkills();
  const [eff, setEff] = useState<Eff>({ physique: null, skill: null });
  const load = useCallback(async () => {
    if (!supabase || !uid) return; const start = isoDate(weekStart()), today = isoDate();
    try {
      const [physique, skill] = await Promise.all([fetchScheduleWeek(supabase, 'physique', start, today), fetchScheduleWeek(supabase, 'skill', start, today)]);
      setEff({ physique, skill }); try { localStorage.setItem(key(uid), JSON.stringify({ weekOf: start, physique, skill })); } catch {}
    } catch { /* offline or not set up yet: keep what we have */ }
  }, [uid]);
  useEffect(() => {
    if (!uid) { setEff({ physique: null, skill: null }); return; }
    try { const c = JSON.parse(localStorage.getItem(key(uid)) || 'null'); if (c && c.weekOf === isoDate(weekStart())) setEff({ physique: c.physique, skill: c.skill }); } catch {}
    void load(); const on = () => { void load(); }; window.addEventListener('online', on); return () => window.removeEventListener('online', on);
  }, [uid, load]);
  useEffect(() => { const h = () => { void load(); }; window.addEventListener('calix:schedule-changed', h); return () => window.removeEventListener('calix:schedule-changed', h); }, [load]);   // the weekly structure or a workout block changed
  useEffect(() => { void load(); }, [week, skWeek, load]);        // a session was finished or created: re-read the real week
  return <C.Provider value={{ eff, refresh: load }}>{children}</C.Provider>;
}
