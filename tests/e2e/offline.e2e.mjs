// v2 fase 6 in de browser: de staande bordtablet zonder verbinding.
// Netwerk uit midden in een leg, herladen zonder verbinding (service worker + bewaard bord), de wedstrijd offline
// uitspelen en bevestigen (bevestiging in de wachtrij), netwerk aan → vanzelf verzonden en bevestigd.
// De admin ziet per bord de stand, "offline sinds", niet verzonden wijzigingen en de laatste synchronisatie.
// Conflict: de wedstrijdtafel voert de uitslag in terwijl de tablet offline is → duidelijke melding, de uitslag
// van de tafel blijft staan en de volgende wedstrijd verschijnt.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild, voor de service worker)
// op http://localhost:3000.
// Gebruik: node tests/e2e/offline.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve, koSetWinner } from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };
const weg = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'hidden', timeout: ms }); return true; } catch { return false; } };
const wacht = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

const opts = { auth: { persistSession: false } };
const sb = createClient(SB_URL, KEY, opts);
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const userId = (await sb.auth.getUser()).data.user.id;
const beheer = createClient(SB_URL, SERVICE, opts);

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const org = await ctx.newPage();
const jsFout = (naam) => (e) => { fouten++; console.log(`  ✗ JS-fout (${naam}): ` + e.message); };
org.on('pageerror', jsFout('organisator'));
const shot = async (p, naam) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${naam}.png` }); };

await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

console.log('Toernooi in de knock-out, tablet op bord 1');
const T = (await sb.from('toernooien').insert({ eigenaar_id: userId, naam: 'Offlinecup', datum: '2027-06-12', borden: 2, modus: 'tablet', status: 'inschrijving', formats: { ko: { start: 301 } } }).select('id').single()).data.id;
for (const n of ['Aad', 'Bep', 'Coen', 'Door', 'Eef', 'Frits', 'Greet', 'Henk']) {
  await sb.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Los', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const code = (await sb.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 1 })).data.code;
const c1 = await b.newContext({ viewport: { width: 800, height: 1280 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL', hasTouch: true });
const t1 = await c1.newPage();
t1.on('pageerror', jsFout('tablet'));
await t1.goto(BASIS + '/bord?code=' + code);
await zie(t1.locator('[data-bordnummer]', { hasText: 'Bord 1' }));

// knock-out met 8 deelnemers (alle vier uit elke poule door): 4 wedstrijden op 2 borden
let s = (await sb.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
await sb.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
s = (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
const st = normaliseer(s.stand);
poulesLoten(st, [4, 4], () => 0.42);
st.phase = 'poolplay';
for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
st.settings.wCount = 4; st.settings.lCount = 0;
koGenerate(st, () => 0.3);
st.phase = 'knockout';
await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'knock-out' });
const naam = (id) => st.players.find((p) => p.id === id).name;
const m1 = st.ko.boards[0].matchId;
const [A, B] = koResolve(st).map[m1].players.map(naam);

const rest = async (n) => Number(await t1.locator(`[data-paneel="${n}"] [data-rest]`).innerText());
const typ = async (getal) => { for (const c of String(getal)) await t1.click(`[data-toets="${c}"]`); await t1.click('[data-toets="ok"]'); };
const apparaat = async () => (await beheer.from('bord_apparaten').select('status, laatst_gezien').eq('toernooi_id', T).is('ontkoppeld_op', null).single()).data;
const winnaarVan = async (m) => {
  const x = (await sb.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data;
  const wn = koResolve(normaliseer(x.stand)).map[m].winner;
  return wn ? naam(wn) : null;
};

ok(await zie(t1.locator('[data-stap="begint"]'), 10000), 'wedstrijd verschijnt: wie begint?');
ok(await t1.evaluate(async () => !!(await navigator.serviceWorker.ready).active), 'service worker actief');
ok(await wacht(() => t1.evaluate(async () => !!(await (await caches.open('dt-paginas-v1')).match('/bord'))), 15000), 'bordpagina bewaard voor gebruik zonder internet');
ok(await wacht(() => t1.evaluate(() => !!localStorage.getItem('dt-bord-laatst'))), 'laatst opgehaalde bord bewaard op de tablet');

console.log('Scoren met verbinding, stand naar de admin');
await t1.click(`[data-begint="${A}"]`);
await t1.click('[data-snel="180"]');
ok(await wacht(async () => /^Leg 1 · (301–121|121–301) \(legs 0–0\)$/.test((await apparaat())?.status?.stand ?? ''), 12000), 'tablet meldt de stand: ' + (await apparaat())?.status?.stand);
await org.goto(BASIS + `/toernooien/${T}/borden`);
const kaart = org.locator('[data-bordkaart="1"]');
ok(await zie(kaart.locator('[data-tablet-stand-tekst]', { hasText: /Leg 1 · (301–121|121–301)/ })), 'admin: stand per bord');
ok(await zie(kaart.locator('[data-laatste-sync]')), 'admin: laatst gesynchroniseerd');
ok(await zie(kaart.locator('[data-nu]', { hasText: `${A} – ${B}` })), 'admin: wie er nu speelt');

console.log('Netwerk uit midden in de leg');
await c1.setOffline(true);
await t1.click('[data-snel="0"]');
await typ(121); await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await wacht(async () => (await t1.locator(`[data-paneel="${B}"]`).getAttribute('data-actief')) === 'ja' && (await rest(A)) === 301), 'offline uitgegooid: leg 2, ' + B + ' begint');
ok(await zie(t1.locator('[data-sync="fout"][data-wachtrij="2"]'), 8000), 'tablet: "Geen verbinding: 2 wijzigingen nog niet verzonden"');
ok(await zie(t1.locator('[data-verbinding="geen"]')), 'kopbalk: geen verbinding');
await t1.click('[data-snel="0"]'); await t1.click('[data-snel="180"]'); await t1.click('[data-snel="0"]');
ok(await wacht(async () => (await rest(A)) === 121), A + ' op 121 (offline)');
await shot(t1, '01-offline-scoren');

console.log('Herladen zonder verbinding');
await t1.reload();
ok(await zie(t1.locator('[data-scherm="scoren"]'), 10000), 'pagina opent zonder verbinding, met het scoorscherm');
ok(await wacht(async () => (await rest(A)) === 121 && (await rest(B)) === 301), 'dezelfde stand: 121–301');
ok((await t1.locator(`[data-paneel="${A}"] [data-legs]`).innerText()) === '1', 'legs 1–0 bewaard');
ok((await beheer.from('beurten').select('id, wedstrijden!inner(toernooi_id)').eq('wedstrijden.toernooi_id', T).eq('ongedaan', false)).data.length === 1, 'server heeft nog maar 1 beurt');

console.log('Admin terwijl de tablet offline is');
// "offline sinds" komt na 50 s zonder melding; hier zetten we laatst_gezien terug, en de wachtrij zoals een tablet
// die hem net vóór het wegvallen meldde
const oud = new Date(Date.now() - 3 * 60_000).toISOString();
const ap = await apparaat();
await beheer.from('bord_apparaten').update({ laatst_gezien: oud, status: { ...ap.status, wachtrij: 3 } }).eq('toernooi_id', T).is('ontkoppeld_op', null);
await org.reload();
ok(await zie(kaart.locator('[data-online="nee"]', { hasText: 'Offline sinds' })), 'admin: "Offline sinds …"');
ok(await zie(kaart.locator('[data-wachtrij="3"]', { hasText: '3 wijzigingen nog niet verzonden' })), 'admin: wijzigingen nog niet verzonden');
ok(await zie(kaart.locator('[data-tablet-stand-tekst]', { hasText: 'Laatst gemelde stand' })), 'admin: laatst gemelde stand');
await shot(org, '02-admin-offline');

console.log('Offline uitspelen en bevestigen');
await typ(121); await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await zie(t1.locator(`[data-scherm="samenvatting"] [data-winnaar="${A}"]`)), 'samenvatting: ' + A + ' wint 2–0');
await t1.click('[data-bevestig]');
ok(await zie(t1.locator('[data-bevestig-wacht]'), 8000), '"Uitslag wordt verzonden zodra er verbinding is"');
await shot(t1, '03-bevestigen-in-wachtrij');
ok(await winnaarVan(m1) === null, 'toernooistand nog zonder winnaar');
await t1.reload();
ok(await zie(t1.locator('[data-bevestig-wacht]'), 10000), 'na herladen staat de bevestiging nog in de wachtrij');

console.log('Netwerk weer aan');
await c1.setOffline(false);
ok(await wacht(async () => (await winnaarVan(m1)) === A, 20000), 'vanzelf verzonden en bevestigd: ' + A + ' door in de knock-out');
ok((await beheer.from('beurten').select('id, wedstrijden!inner(toernooi_id)').eq('wedstrijden.toernooi_id', T).eq('ongedaan', false)).data.length === 7, 'alle 7 beurten op de server (geen dubbele)');
ok(await zie(t1.locator('[data-stap="begint"]'), 15000), 'tablet: de volgende wedstrijd verschijnt');
ok(await wacht(async () => { const x = (await apparaat()).status; return x?.wachtrij === 0 && x?.bevestigen === false; }, 25000), 'tablet meldt: wachtrij leeg');
await org.reload();
ok(await zie(kaart.locator('[data-online="ja"]')) && await kaart.locator('[data-wachtrij]').count() === 0, 'admin: online, niets meer in de wachtrij');
const stap = (await sb.from('toernooi_stappen').select('label').eq('toernooi_id', T).order('id', { ascending: false }).limit(1)).data;
ok(stap?.[0]?.label?.includes(`${A} wint 2–0`), 'stap in het verloop: ' + stap?.[0]?.label);

console.log('Conflict: de wedstrijdtafel voert de uitslag in terwijl de tablet offline is');
s = (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
const st2 = normaliseer(s.stand);
const m2 = st2.ko.boards.find((x) => x.n === 1).matchId;
const [C, D] = koResolve(st2).map[m2].players;
await t1.click(`[data-begint="${naam(C)}"]`);
await t1.click('[data-snel="100"]');
await wacht(async () => !(await t1.locator('[data-sync="fout"]').count()) && (await beheer.from('wedstrijden').select('status').eq('toernooi_id', T).eq('sleutel', m2).neq('status', 'geannuleerd').single()).data?.status === 'bezig');
await c1.setOffline(true);
await t1.click('[data-snel="60"]'); await t1.click('[data-snel="140"]');
ok(await zie(t1.locator('[data-sync="fout"]'), 8000), 'tablet scoort offline door');
ok(koSetWinner(st2, m2, D) === true, 'tafel: winnaar ' + naam(D));
const op = await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st2, p_label: `Bord 1: ${naam(D)} wint` });
ok(!op.error, 'tafel heeft de uitslag opgeslagen');
await c1.setOffline(false);
ok(await zie(t1.locator('[data-bord-bericht]', { hasText: 'afgehandeld' }), 20000), 'tablet: melding "de wedstrijdtafel heeft … afgehandeld"');
await shot(t1, '04-conflict');
ok(await winnaarVan(m2) === naam(D), 'de uitslag van de tafel blijft staan (' + naam(D) + ')');
const w2 = (await beheer.from('wedstrijden').select('status').eq('toernooi_id', T).eq('sleutel', m2)).data;
ok(w2.length === 1 && w2[0].status === 'geannuleerd', 'de tabletwedstrijd is vervallen');
ok(await zie(t1.locator('[data-stap="begint"], [data-scherm="wachten"]'), 10000), 'tablet toont de volgende wedstrijd of wacht');
await t1.click('[data-bord-bericht]');
ok(await weg(t1.locator('[data-bord-bericht]')), 'melding weg na tikken');

await b.close();
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
