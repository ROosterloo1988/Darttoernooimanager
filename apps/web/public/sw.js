/*
 * Service worker van Flightboard: de wedstrijdtafel blijft werken als het internet in de zaal wegvalt.
 *
 * - /_next/static (scripts, stijlen, lettertypen; bestandsnamen veranderen bij elke versie): uit de cache.
 * - Wedstrijdtafel-pagina's: eerst het netwerk, zonder verbinding de laatst bewaarde versie. De stand zelf
 *   en de wijzigingen die nog opgeslagen moeten worden staan in localStorage (zie gebruik-stand.ts).
 * - De bordtablet (/bord): idem. De pagina zelf bevat geen gegevens; het bord, de beurten en wat nog
 *   verzonden moet worden staan in localStorage van de tablet (zie components/bord).
 * - Andere pagina's zonder verbinding: een offline-pagina met links naar de bewaarde wedstrijdtafels.
 * Alleen GET-verzoeken naar deze site; de database (Supabase) en serveracties gaan nooit via de cache.
 * Bij uitloggen worden de bewaarde pagina's gewist (bericht "wissen").
 */
const VERSIE = "v2"; // v2: Flightboard (nieuwe naam en iconen)
const STATISCH = "dt-statisch-" + VERSIE;
const PAGINAS = "dt-paginas-" + VERSIE;
const OFFLINE = "/offline.html";
const VOORAF = [OFFLINE, "/icoon-192.png", "/icoon.svg", "/merk/flightboard-icoon.svg", "/merk/flightboard-scorebord.svg"];
// pagina's die zonder verbinding moeten openen: de wedstrijdtafel en de bordtablet
const TAFEL = /^(\/toernooien\/[0-9a-f-]{36}\/wedstrijdtafel|\/bord)\/?$/;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATISCH).then((c) => c.addAll(VOORAF)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("dt-") && k !== STATISCH && k !== PAGINAS) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function uitCache(req) {
  const c = await caches.open(STATISCH);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone());
  return res;
}

/** Pagina bewaren als het een echte wedstrijdtafel is (niet doorgestuurd naar inloggen). */
async function paginaBewaren(url, res) {
  if (!res.ok || res.redirected || !TAFEL.test(new URL(res.url || url).pathname)) return;
  const c = await caches.open(PAGINAS);
  await c.put(new URL(url).pathname, res);
}

async function pagina(req) {
  const pad = new URL(req.url).pathname;
  try {
    const res = await fetch(req);
    if (TAFEL.test(pad)) paginaBewaren(req.url, res.clone());
    return res;
  } catch {
    const c = await caches.open(PAGINAS);
    const hit = (await c.match(pad)) || (await c.match(pad.replace(/\/$/, "")));
    if (hit) return hit;
    return (await caches.match(OFFLINE)) || new Response("Geen verbinding", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) { e.respondWith(uitCache(req)); return; }
  if (req.mode === "navigate") { e.respondWith(pagina(req)); return; }
  if (VOORAF.includes(url.pathname)) e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});

self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "bewaar") {
    // scripts die al geladen waren voordat de service worker actief werd, en de huidige wedstrijdtafel
    e.waitUntil((async () => {
      const c = await caches.open(STATISCH);
      for (const u of d.statisch || []) {
        try { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } } catch { /* volgende keer */ }
      }
      if (d.pagina && TAFEL.test(new URL(d.pagina).pathname)) {
        try { const r = await fetch(d.pagina, { credentials: "same-origin" }); await paginaBewaren(d.pagina, r); } catch { /* geen verbinding */ }
      }
    })());
  } else if (d.type === "wissen") {
    e.waitUntil(caches.delete(PAGINAS));
  }
});
