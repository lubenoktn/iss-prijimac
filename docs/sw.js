// Každé vydanie má vlastnú ucelenú kópiu appky: súbory z rôznych vydaní sa nikdy nezmiešajú.
// Pri každej zmene zvýš číslo tu aj VERSION v app.js, inak sa k ľuďom nedostane.
const C = 'iss-11', F = ['./', 'index.html', 'style.css', 'app.js', 'pass.js', 'rx.js', 'field.js', 'layout.js', 'extras.js', 'mix.js', 'mixworker.js', 'zip.js', 'db.js', 'orbit.js', 'cycle.js', 'satellite.js', 'decoder.js', 'encoder.js', 'worker.js', 'worklet.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x.startsWith('iss-')).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(caches.open(C).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
