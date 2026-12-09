/* CALIX service worker. Hand-written for a static export. Purpose: open the app and every page offline, show reminders (Web Push).
   RULES: it never touches Supabase or any other site (only same-origin GET requests and Google Fonts are handled), so login and data are never cached here.
   Pages: network first (always fresh when online), device copy when offline. Hashed build files (/_next/static): cache first (they never change).
   An update waits until the person taps "Refresh" (the app sends SKIP_WAITING), so nothing is swapped in the middle of a workout. */
const V = 'v1';
const PAGES = 'calix-pages-' + V, STATIC = 'calix-static-' + V, FONTS = 'calix-fonts-' + V;
const ROUTES = ['/', '/onboarding', '/setup', '/profile', '/workouts', '/workout', '/train', '/skills', '/skill', '/skill-session', '/schedule', '/history', '/progress'];
const ASSET_RE = /\/_next\/static\/[A-Za-z0-9_\-.\/]+\.(?:js|css|woff2?|png|svg|ico)/g;

const norm = (p) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);

async function cacheAssetsFrom(html) {
  const found = new Set(html.match(ASSET_RE) || []);
  const c = await caches.open(STATIC);
  await Promise.all([...found].map(async (u) => { try { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } } catch (e) {} }));
}
async function storePage(path, res) {
  const copy = res.clone();
  const c = await caches.open(PAGES); await c.put(path, res);
  try { const html = await copy.text(); await cacheAssetsFrom(html); } catch (e) {}
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // Best effort: a route that cannot be fetched now is cached the first time it is visited.
    await Promise.all(ROUTES.map(async (r) => { try { const res = await fetch(r, { cache: 'reload' }); if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) await storePage(r, res); } catch (err) {} }));
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = [PAGES, STATIC, FONTS];
    for (const k of await caches.keys()) if (k.startsWith('calix-') && !keep.includes(k)) await caches.delete(k);   // old versions go
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

async function navigate(req) {
  const path = norm(new URL(req.url).pathname);
  const c = await caches.open(PAGES);
  const net = fetch(req).then(async (res) => {
    if (res.ok && (res.headers.get('content-type') || '').includes('text/html') && ROUTES.includes(path)) { await storePage(path, res.clone()); }
    return res;
  });
  const fallback = async () => (await c.match(path)) || (await c.match('/'));
  try {
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 3500));
    return await Promise.race([net, timeout]);                 // online: the fresh page
  } catch (err) {
    const hit = await fallback();                              // offline or very slow: the device copy
    if (hit) { net.catch(() => {}); return hit; }
    return net;                                                // nothing cached yet: keep waiting for the network
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.origin === location.origin) {
    if (url.pathname === '/sw.js' || url.pathname === '/version.json') return;               // always from the network
    if (req.mode === 'navigate') { e.respondWith(navigate(req)); return; }
    if (url.pathname.startsWith('/_next/static/')) {
      e.respondWith((async () => { const c = await caches.open(STATIC); const hit = await c.match(req); if (hit) return hit;
        const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; })());
      return;
    }
    if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
      e.respondWith((async () => { const c = await caches.open(STATIC); const hit = await c.match(req);
        const go = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || go; })());
      return;
    }
    if (url.pathname.endsWith('.txt')) {            // page data used when moving between pages: network first, device copy offline
      e.respondWith((async () => { const c = await caches.open(PAGES);
        try { const res = await fetch(req); if (res.ok) c.put(url.pathname, res.clone()); return res; }
        catch (err) { const hit = await c.match(url.pathname); if (hit) return hit; throw err; } })());
      return;
    }
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {       // the Inter Tight font: use the device copy when offline
    e.respondWith((async () => { const c = await caches.open(FONTS); const hit = await c.match(req);
      const go = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || go; })());
  }
});

// ---- Reminders (Web Push) ----
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) {}
  const opts = { body: d.body || '', tag: d.tag || 'calix', icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', data: { url: d.url || '/' }, silent: d.sound === false };
  if (d.vibrate !== false) opts.vibrate = [200, 100, 200];
  e.waitUntil(self.registration.showNotification(d.title || 'CALIX', opts));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { try { await c.navigate(target); } catch (err) {} return c.focus(); } }
    return self.clients.openWindow(target);
  })());
});
