/* ZapHop service worker: opens offline, receives shares, shows notifications. */
const CACHE = 'zaphop-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('zaphop-v') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname === '/share') return e.respondWith(receiveShare(e.request));
  if (e.request.method !== 'GET') return;
  // Hashed files never change; pages come fresh and fall back to the last copy.
  if (url.pathname.startsWith('/assets/')) e.respondWith(cacheFirst(e.request));
  else if (e.request.mode === 'navigate') e.respondWith(freshFirst(e.request));
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}
async function freshFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put('/', res.clone());
    return res;
  } catch {
    return (await cache.match('/')) ?? Response.error();
  }
}

/** The phone's share sheet posts here; the app picks it up on the next screen. */
async function receiveShare(req) {
  const form = await req.formData();
  const cache = await caches.open('zaphop-shared');
  const text = [form.get('text'), form.get('url')].filter(Boolean).join('\n') || form.get('title');
  if (text) await cache.put('/shared/text', new Response(text));
  let n = 0;
  for (const f of form.getAll('files')) {
    if (f.size) await cache.put(`/shared/file-${n++}`, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' } }));
  }
  return Response.redirect('/app?shared=1', 303);
}

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* empty push */ }
  e.waitUntil(self.registration.showNotification(d.title ?? 'ZapHop', { body: d.body ?? 'Something arrived.', icon: '/icon-192.png', badge: '/badge.png', tag: d.tag ?? 'zaphop' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => new URL(c.url).pathname.startsWith('/app'));
    return open ? open.focus() : self.clients.openWindow('/app');
  })());
});
