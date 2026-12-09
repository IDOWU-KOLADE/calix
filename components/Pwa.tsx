'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BUILD_ID, startInstallCapture } from '@/lib/pwa';

// Registers the service worker (production only) and shows "A new version is ready" when a newer deployment exists.
// It never reloads the app by itself: the person taps Refresh. The banner is hidden on the workout screen.
export default function Pwa() {
  const path = usePathname();
  const [ready, setReady] = useState(false);
  const reg = useRef<ServiceWorkerRegistration | null>(null); const asked = useRef(false);
  useEffect(() => {
    startInstallCapture();
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
    let dead = false;
    const watch = (r: ServiceWorkerRegistration) => {
      if (r.waiting && navigator.serviceWorker.controller) setReady(true);
      r.addEventListener('updatefound', () => { const w = r.installing; if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) setReady(true); }); });
    };
    navigator.serviceWorker.register('/sw.js').then(r => { if (dead) return; reg.current = r; watch(r); }).catch(() => {});
    const reloadOnSwap = () => { if (asked.current) location.reload(); };          // only after the person tapped Refresh
    navigator.serviceWorker.addEventListener('controllerchange', reloadOnSwap);
    const check = async () => {
      try { const r = await fetch('/version.json', { cache: 'no-store' }); if (!r.ok) return; const j = await r.json(); if (j?.id && j.id !== BUILD_ID) setReady(true); void reg.current?.update(); } catch { /* offline: nothing to check */ }
    };
    void check(); const t = setInterval(check, 30 * 60 * 1000); const vis = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); navigator.serviceWorker.removeEventListener('controllerchange', reloadOnSwap); };
  }, []);
  function refresh() {
    asked.current = true;
    const w = reg.current?.waiting;
    if (w) w.postMessage('SKIP_WAITING'); else location.reload();
    setTimeout(() => location.reload(), 1500);             // if no worker was waiting (only the page files changed), a plain reload loads the new version
  }
  if (!ready || path === '/train') return null;
  return (<div className="updatebar" role="status"><span>A new version of CALIX is ready.</span><button className="btn" onClick={refresh}>Refresh</button></div>);
}
