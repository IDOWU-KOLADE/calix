'use client';
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { cached } from '@/lib/tables';
// Loads one table with a device fallback. loading / error / offline are explicit so every screen can show a real state.
export function useRemote<T>(uid: string, name: string, fetcher: (db: SupabaseClient) => Promise<T>) {
  const [data, setData] = useState<T | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [offline, setOffline] = useState(false);
  const load = useCallback(async () => {
    if (!supabase || !uid) return; setError('');
    try { const r = await cached(uid, name, () => fetcher(supabase!)); setData(r.data); setOffline(r.offline); }
    catch (e: any) { setError(e?.message || 'Could not load.'); } finally { setLoading(false); }
  }, [uid, name]);          // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const h = () => { void load(); }; window.addEventListener('online', h); return () => window.removeEventListener('online', h); }, [load]);
  return { data, loading, error, offline, reload: load };
}
