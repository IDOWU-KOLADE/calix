'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import { supabase } from '@/lib/supabase';
import { SkillData, emptySkillData, fetchSkillData, readSkillCache, writeSkillCache } from '@/lib/skills';
import { WeekMap, addDays, fetchWeek, isoDate, weekStart } from '@/lib/session';

type SkillsCtx = { data: SkillData; week: WeekMap; ready: boolean; reload: () => Promise<void>; refreshWeek: () => Promise<void> };
const C = createContext<SkillsCtx | null>(null);
export const useSkills = () => { const c = useContext(C); if (!c) throw new Error('useSkills outside SkillsProvider'); return c; };

// Loads the skill setup and this week's dated SKILL sessions. Separate from physique on purpose: nothing here touches physique data.
export function SkillsProvider({ children }: { children: React.ReactNode }) {
  const { uid } = useApp();
  const [data, setData] = useState<SkillData>(emptySkillData()); const [week, setWeek] = useState<WeekMap>({}); const [ready, setReady] = useState(false);
  const dataRef = useRef(data); dataRef.current = data;
  const load = useCallback(async (withData: boolean) => {
    if (!supabase || !uid) return;
    const from = weekStart(), weekOf = isoDate(from);
    try {
      let d = dataRef.current; if (withData) { d = await fetchSkillData(supabase); setData(d); }
      try { await supabase.rpc('materialize_skill', { p_today: isoDate() }); } catch { /* best effort: reading still works */ }
      const w = await fetchWeek(supabase, weekOf, isoDate(addDays(from, 6)), 'skill'); setWeek(w);
      writeSkillCache(uid, { data: d, week: w, weekOf });
    } catch { /* offline or migration 006 not run yet: keep what the device has */ }
    finally { setReady(true); }
  }, [uid]);
  useEffect(() => {
    if (!uid) { setData(emptySkillData()); setWeek({}); setReady(false); return; }
    const c = readSkillCache(uid); if (c) { setData(c.data); if (c.weekOf === isoDate(weekStart())) setWeek(c.week); setReady(true); }
    void load(true);
    const on = () => { void load(true); }; window.addEventListener('online', on); return () => window.removeEventListener('online', on);
  }, [uid, load]);
  return <C.Provider value={{ data, week, ready, reload: () => load(true), refreshWeek: () => load(false) }}>{children}</C.Provider>;
}
