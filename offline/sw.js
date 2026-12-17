// Service worker: laat de app offline werken na het eerste bezoek.
// Strategie: direct uit de cache laden en op de achtergrond een nieuwere versie ophalen
// (die is bij de volgende keer openen actief).
const CACHE = 'darttoernooi-v2'; // v2: Flightboard (nieuwe naam en iconen)
const BESTANDEN = ['./', './index.html', './darttoernooi.html', './manifest.webmanifest', './icons/icoon.svg', './icons/icoon-180.png', './icons/icoon-192.png', './icons/icoon-512.png', './icons/icoon-512-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BESTANDEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const netwerk = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (cached) { e.waitUntil(netwerk); return cached; }
    const res = await netwerk;
    return res || new Response('Offline en nog niet opgeslagen. Open de app eerst één keer met internet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});
