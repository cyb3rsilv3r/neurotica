// Minimal offline service worker.
//  • Pages (navigations): network first, so a new deploy shows on the next
//    load; falls back to the saved copy when offline.
//  • Hashed build assets: cache first (their names change every build).
// It does NOT run reminder logic; browsers do not guarantee background
// execution. Reminder escalation runs only while the app is open.
const CACHE = 'neurotica-v10';
// Save the app shell on install, so it works offline right after the first visit.
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    try {
      const res = await fetch('./index.html', { cache: 'no-store' });
      if (!res.ok) return;
      const html = await res.clone().text();
      await c.put('./index.html', res);
      const urls = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|woff2?|png|svg|webmanifest))"/g)].map((m) => new URL(m[1], self.location.href).href);
      await Promise.all(urls.map((u) => c.add(u).catch(() => {})));
    } catch { /* offline during install: cached on next visit */ }
  }));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (new URL(req.url).pathname.endsWith('/free.html')) return; // the public free-time page is separate from the app
  if (req.mode === 'navigate' || req.destination === 'document') {
    e.respondWith(
      fetch(req).then((res) => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); } return res; })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match(req)))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit || caches.match('./index.html'));
      return hit || net;
    })
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('./'))));
});
