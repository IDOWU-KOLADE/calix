// PWA helpers: install prompt, standalone/iOS detection, build id. No data is stored by anything here.
import { useEffect, useState } from 'react';
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || 'local';
let deferred: any = null; const subs = new Set<() => void>(); let started = false;
export function startInstallCapture() {            // called once from the root layout; Android Chrome only fires this event if the app is installable
  if (started || typeof window === 'undefined') return; started = true;
  window.addEventListener('beforeinstallprompt', (e: any) => { e.preventDefault(); deferred = e; subs.forEach(f => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach(f => f()); });
}
export const isStandalone = () => { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } };
export const isIOS = () => { try { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch { return false; } };
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferred) return 'unavailable';
  const d = deferred; deferred = null; subs.forEach(f => f());
  try { await d.prompt(); const r = await d.userChoice; return r?.outcome === 'accepted' ? 'accepted' : 'dismissed'; } catch { return 'unavailable'; }
}
export type InstallState = { standalone: boolean; ios: boolean; canPrompt: boolean };
export function useInstallState(): InstallState {
  const [s, setS] = useState<InstallState>({ standalone: false, ios: false, canPrompt: false });
  useEffect(() => { const f = () => setS({ standalone: isStandalone(), ios: isIOS(), canPrompt: !!deferred }); f(); subs.add(f); return () => { subs.delete(f); }; }, []);
  return s;
}
