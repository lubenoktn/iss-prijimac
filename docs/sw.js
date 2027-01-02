// Najprv sieť (rýchlo), inak uložená kópia: appka sa sama aktualizuje a na lúke ide offline.
const C = 'iss-9', F = ['./', 'index.html', 'style.css', 'app.js', 'pass.js', 'rx.js', 'field.js', 'db.js', 'orbit.js', 'cycle.js', 'layout.js', 'satellite.js', 'decoder.js', 'encoder.js', 'worker.js', 'worklet.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x.startsWith('iss-')).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(C), old = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(u.origin + u.pathname, r.clone()); return r; });
    if (!old) return net;
    net.catch(() => { });
    return Promise.race([net.then(r => r.ok ? r : old).catch(() => old), new Promise(r => setTimeout(() => r(old), 1500))]);
  })());
});
