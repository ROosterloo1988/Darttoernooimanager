// End-to-end test fase 6: offline werken en JSON-uitwisseling met de offline app.
// Twee tablets spelen de knock-out van het Clubkampioenschap. Het internet van tablet 1 valt weg: hij werkt
// door (ook na herladen, via de service worker), ongedaan maken werkt lokaal, en alles wordt opgeslagen zodra
// er weer verbinding is, samen met wat tablet 2 intussen deed. Een echte botsing wordt gemeld.
// Daarna: online export → offline app → uitslag in de offline app → export → import in een ander online toernooi.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/fase6.e2e.mjs [map-voor-screenshots]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import * as D from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
const OFFLINE_APP = 'file://' + path.resolve(import.meta.dirname, '../../offline/darttoernooi.html');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fase6-'));
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const CLUB = '10000000-0000-4000-a000-000000000003';
const KERST = '10000000-0000-4000-a000-000000000004';
const tafelUrl = (id) => `${BASIS}/toernooien/${id}/wedstrijdtafel`;

/* ---------- knock-out klaarzetten via de database (de poulefase is in fase 3 al getest) ---------- */
const db = createClient(SB_URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
{ const { error } = await db.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' }); if (error) throw error; }
async function stand(id) { const { data } = await db.from('toernooi_stand').select('versie, stand').eq('toernooi_id', id).maybeSingle(); return data; }
{
  const { data: start, error } = await db.rpc('toernooi_starten', { p_toernooi: CLUB, p_versie: 0 });
  if (error || !start.ok) throw new Error('starten: ' + (error?.message ?? JSON.stringify(start)));
  const st = start.stand;
  let s = 7; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  D.poulesLoten(st, [4, 4, 4], rnd); st.phase = 'poolplay';
  for (const p of st.pools) p.ranking = [...p.players];
  if (D.koGenerate(st, rnd) !== true) throw new Error('knock-out');
  st.phase = 'knockout'; D.koRefresh(st);
  const { data: r } = await db.rpc('stand_opslaan', { p_toernooi: CLUB, p_versie: start.versie, p_stand: st, p_label: 'Knock-out schema gemaakt' });
  if (!r.ok) throw new Error('opslaan');
}

const browser = await chromium.launch();
async function sessie(breed = 1280, hoog = 860) {
  const ctx = await browser.newContext({ viewport: { width: breed, height: hoog }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
  return { ctx, page };
}
async function login(page, email) {
  await page.goto(BASIS + '/inloggen');
  await page.fill('#email', email); await page.fill('#wachtwoord', 'darts123');
  await page.click('button:has-text("Inloggen")');
  await page.waitForURL('**/dashboard');
}
async function zie(loc, ms = 8000) { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } }
async function wacht(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch { /* pagina laadt */ } await new Promise((r) => setTimeout(r, 150)); } return false; }
const shot = async (page, naam) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png`, fullPage: true }); };
const tab = (page, naam) => page.locator('.tafel .subnav .tab', { hasText: naam }).first().click();
const versie = async (page) => +(await page.locator('.tafel').getAttribute('data-versie'));
const wachtend = async (page) => +(await page.locator('.tafel .live').getAttribute('data-wachtend'));
const liveTekst = (page) => page.locator('.tafel .live').innerText();
async function rustig(page) { await wacht(async () => { const t = await liveTekst(page); return !t.includes('opslaan') && !t.includes('synchroniseren'); }); }
/** Uitslag op een bord invoeren; geeft de naam van de winnaar. */
async function uitslag(page, bord, i = 0) {
  await page.locator(`button.bcard[data-bord="${bord}"]`).click();
  const knop = page.locator('.tafel .dlg .winbtn').nth(i);
  await knop.waitFor();
  const naam = (await knop.innerText()).split('\n')[0].replace('🏆 ', '').trim();
  await knop.click();
  await page.locator('.tafel .dlg .winbtn').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  return naam;
}
const winnaarOp = async (id, matchId) => { const s = (await stand(id)).stand; return D.koResolve(s).map[matchId].winner; };
const naamVan = (st, pid) => st.players.find((p) => p.id === pid)?.name;

console.log('Installeerbare app');
{
  const m = await fetch(BASIS + '/manifest.webmanifest');
  const j = await m.json();
  ok(m.ok && j.name === 'Flightboard' && j.description?.includes('Elke pijl, elk bord, live.') && j.display === 'standalone' && j.start_url === '/dashboard' && j.icons.length === 3, 'manifest: naam, standalone, start op het dashboard, 3 iconen');
  const sw = await fetch(BASIS + '/sw.js');
  ok(sw.ok && /no-cache/.test(sw.headers.get('cache-control')) && (await sw.text()).includes('wedstrijdtafel'), 'service worker wordt altijd vers opgehaald');
  const off = await fetch(BASIS + '/offline.html', { redirect: 'manual' });
  ok(off.status === 200 && (await off.text()).includes('Geen verbinding'), 'offline-pagina zonder inloggen bereikbaar');
  ok((await fetch(BASIS + '/icoon-512-maskable.png')).ok, 'iconen bereikbaar');
}

const org = await sessie();
const mw = await sessie(1024, 768);
await login(org.page, 'organisator@demo.nl');
await login(mw.page, 'medewerker@demo.nl');
const A = org.page, B = mw.page;
await A.goto(tafelUrl(CLUB)); await B.goto(tafelUrl(CLUB));

console.log('Voorbereiden op offline werken');
ok(await A.evaluate(async () => !!(await navigator.serviceWorker.ready).active), 'service worker actief');
const tafelPad = `/toernooien/${CLUB}/wedstrijdtafel`;
ok(await wacht(() => A.evaluate(async (p) => !!(await (await caches.open('dt-paginas-v2')).match(p)), tafelPad), 15000), 'wedstrijdtafel op dit apparaat bewaard voor gebruik zonder internet');
ok(await wacht(() => A.evaluate(async () => (await (await caches.open('dt-statisch-v2')).keys()).filter((r) => r.url.includes('/_next/static/')).length >= 5), 15000), 'scripts en stijlen bewaard');
ok(await zie(A.locator('.tafel .live.aan')) && await zie(B.locator('.tafel .live.aan')), 'beide tablets live');
await tab(A, 'Overzicht'); await tab(B, 'Overzicht');
const borden = await A.locator('button.bcard[data-bord]').evaluateAll((els) => els.map((e) => e.dataset.bord));
ok(borden.length >= 3, `${borden.length} borden met een wedstrijd`);
const begin = (await stand(CLUB)).stand;
const opBord = (st, n) => st.ko.boards.find((b) => String(b.n) === String(n)).matchId;
const [m0, m1, mL] = [opBord(begin, borden[0]), opBord(begin, borden[1]), opBord(begin, borden[borden.length - 1])];

console.log('Internet valt weg op tablet 1');
await org.ctx.setOffline(true);
ok(await zie(A.locator('.tafel .live.offline', { hasText: 'Offline' })), 'tablet 1 toont "Offline"');
ok(await zie(A.locator('.tafel .toast.show', { hasText: 'Geen verbinding. Je kunt gewoon doorgaan' })), 'melding: je kunt gewoon doorgaan');
const w0 = await uitslag(A, borden[0]);
ok(await wacht(async () => (await wachtend(A)) === 1 && (await liveTekst(A)).includes('1 wijziging wacht')), `uitslag ingevoerd zonder internet (${w0} wint), 1 wijziging wacht`);
ok((await A.locator('.tafel .undolbl').innerText()).includes('Winnaar ' + w0), 'laatste stap zichtbaar op tablet 1');
await shot(A, '01-offline-wacht');
const wL = await uitslag(B, borden[borden.length - 1]);
await rustig(B);
ok(await wacht(async () => (await winnaarOp(CLUB, mL)) !== null), `tablet 2 (online) voert intussen een andere uitslag in (${wL} wint)`);
ok((await winnaarOp(CLUB, m0)) === null, 'de offline uitslag staat nog niet in de database');

console.log('Herladen zonder internet');
await A.reload();
ok(await zie(A.locator('.tafel')), 'wedstrijdtafel opent zonder internet (service worker)');
ok(await wacht(async () => (await wachtend(A)) === 1 && (await liveTekst(A)).includes('Offline')), 'na herladen: nog steeds offline, 1 wijziging wacht');
ok(await wacht(async () => (await A.locator('.tafel .undolbl').innerText()).includes('Winnaar ' + w0)), 'de offline uitslag is na herladen bewaard gebleven');
const w1 = await uitslag(A, borden[1]);
ok(await wacht(async () => (await wachtend(A)) === 2), `nog een uitslag (${w1} wint): 2 wijzigingen wachten`);
await A.click('.tafel .tafelbalk button[title="Ongedaan maken"]');
ok(await zie(A.locator('.tafel .toast.show', { hasText: 'Ongedaan gemaakt: Winnaar ' + w1 })) && await wacht(async () => (await wachtend(A)) === 1), 'ongedaan maken werkt ook zonder internet');
const w1b = await uitslag(A, borden[1], 1);
ok(await wacht(async () => (await wachtend(A)) === 2), `andere winnaar gekozen (${w1b}): 2 wijzigingen wachten`);
await tab(A, 'Beheer');
ok(await zie(A.locator('[data-wachtend-lijst]', { hasText: 'Nog niet opgeslagen (geen verbinding)' })) &&
  (await A.locator('[data-wachtend-lijst] li').count()) === 2, 'Beheer toont de 2 wachtende wijzigingen');
await shot(A, '02-beheer-wachtend');

console.log('Verbinding terug');
await org.ctx.setOffline(false);
let hersteld = false;
ok(await wacht(async () => { if (await A.locator('.tafel .toast.show', { hasText: 'Verbinding hersteld: 2 wijzigingen opgeslagen' }).count()) hersteld = true; return (await wachtend(A)) === 0; }, 20000), 'wachtrij leeg na herstel');
ok(hersteld || await zie(A.locator('.tafel .toast.show', { hasText: 'Verbinding hersteld' }), 3000), 'melding: verbinding hersteld, 2 wijzigingen opgeslagen');
await shot(A, '03-hersteld');
ok((await winnaarOp(CLUB, m0)) !== null && (await winnaarOp(CLUB, m1)) !== null && (await winnaarOp(CLUB, mL)) !== null, 'database: uitslagen van beide tablets staan erin');
const na = (await stand(CLUB)).stand;
ok(naamVan(na, await winnaarOp(CLUB, m0)) === w0 && naamVan(na, await winnaarOp(CLUB, m1)) === w1b && naamVan(na, await winnaarOp(CLUB, mL)) === wL, 'database: de juiste winnaars (ook de na ongedaan maken gekozen winnaar)');
ok(await wacht(async () => (await versie(A)) === (await versie(B)), 15000), 'beide tablets weer op dezelfde versie');
ok(await zie(A.locator('.tafel .live.aan'), 30000), 'tablet 1 weer live');
await tab(B, 'Beheer');
ok(await zie(B.locator('[data-geschiedenis] li', { hasText: 'Winnaar ' + w1b })), 'tablet 2 ziet de offline stappen in de geschiedenis');
ok(await B.locator('[data-import]').count() === 0, 'medewerker heeft geen importknop');

console.log('Botsing: dezelfde wedstrijd op twee tablets');
await tab(A, 'Overzicht'); await tab(B, 'Overzicht');
await rustig(A); await rustig(B);
const nu = (await stand(CLUB)).stand;
const bordC = (await A.locator('button.bcard[data-bord]').evaluateAll((els) => els.map((e) => e.dataset.bord)))[0];
const mC = opBord(nu, bordC);
await org.ctx.setOffline(true);
await zie(A.locator('.tafel .live.offline'));
const wA = await uitslag(A, bordC, 0);
const wB = await uitslag(B, bordC, 1);
await rustig(B);
ok(wA !== wB && naamVan(nu, await winnaarOp(CLUB, mC)) === wB, `tablet 1 (offline): ${wA} wint, tablet 2: ${wB} wint`);
await A.reload();   // de actie zelf is dan niet meer bekend: samenvoegen op gegevensniveau
await zie(A.locator('.tafel'));
await org.ctx.setOffline(false);
ok(await zie(A.locator('.tafel .toast.show', { hasText: 'niet verwerkt omdat op een ander apparaat hetzelfde anders is ingevuld' }), 20000), 'botsing gemeld: wijziging niet verwerkt');
await shot(A, '04-botsing');
ok(await wacht(async () => (await wachtend(A)) === 0), 'wachtrij leeg');
ok(naamVan(nu, await winnaarOp(CLUB, mC)) === wB, 'de uitslag van tablet 2 blijft staan');
ok(await wacht(async () => (await versie(A)) === (await versie(B)), 15000), 'tablets weer gelijk');

console.log('Offline-pagina');
await org.ctx.setOffline(true);
await A.goto(BASIS + '/dashboard').catch(() => {});
ok(await zie(A.locator('h1', { hasText: 'Geen verbinding' })), 'andere pagina zonder internet: offline-pagina');
ok(await zie(A.locator('a', { hasText: 'Wedstrijdtafel: Clubkampioenschap' })), 'met een link naar de bewaarde wedstrijdtafel');
await shot(A, '05-offline-pagina');
await A.click('a:has-text("Wedstrijdtafel: Clubkampioenschap")');
ok(await zie(A.locator('.tafel .live.offline')), 'wedstrijdtafel opent vanaf de offline-pagina');
await org.ctx.setOffline(false);
await A.goto(tafelUrl(CLUB));
await zie(A.locator('.tafel .live.aan'), 20000);

console.log('Export naar de offline app');
await tab(A, 'Beheer');
const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button:has-text("Back-up exporteren")')]);
const exportPad = path.join(TMP, 'online.json'); await dl.saveAs(exportPad);
const online = JSON.parse(fs.readFileSync(exportPad, 'utf8'));
const onlineWinnaars = Object.values(online.state.ko.m).filter((m) => m.winner).length;
const off = await sessie();
await off.page.goto(OFFLINE_APP);
await off.page.click('[data-a="go"][data-v="menu"]');
await off.page.setInputFiles('#importFile', exportPad);
await off.page.click('#dlg .pri');
const offState = () => off.page.evaluate(() => JSON.parse(JSON.stringify(window.__dart.state)));
let s1 = await offState();
ok(s1.name === 'Clubkampioenschap' && s1.players.length === 12 && s1.phase === 'knockout', 'offline app opent de online back-up (12 spelers, knock-out)');
ok(Object.values(s1.ko.m).filter((m) => m.winner).length === onlineWinnaars, `offline app heeft dezelfde ${onlineWinnaars} uitslagen`);
await off.page.click('[data-a="go"][data-v="dash"]');
await off.page.locator('button.bcard[data-a="match"]').first().click();
await off.page.locator('.winbtn').first().click();
s1 = await offState();
const offlineWinnaars = Object.values(s1.ko.m).filter((m) => m.winner).length;
ok(offlineWinnaars === onlineWinnaars + 1, 'uitslag ingevoerd in de offline app');
await shot(off.page, '06-offline-app');
await off.page.click('[data-a="go"][data-v="menu"]');
const [dl2] = await Promise.all([off.page.waitForEvent('download'), off.page.click('[data-a="export"]')]);
const offlinePad = path.join(TMP, 'offline.json'); await dl2.saveAs(offlinePad);

console.log('Import uit de offline app in een ander toernooi');
await A.goto(tafelUrl(KERST));
await tab(A, 'Beheer');
ok(await zie(A.locator('h2', { hasText: 'Back-up importeren' })), 'nog niet gestart: importeren bij Beheer');
const ongeldig = path.join(TMP, 'ongeldig.json'); fs.writeFileSync(ongeldig, '{"app":"iets anders"}');
await A.setInputFiles('input[aria-label="Back-upbestand"]', ongeldig);
ok(await zie(A.locator('.tafel .toast.show', { hasText: 'geen geldig back-upbestand' })), 'ongeldig bestand geweigerd');
await A.setInputFiles('input[aria-label="Back-upbestand"]', offlinePad);
ok(await zie(A.locator('.tafel .dlg', { hasText: '12 deelnemers (knock-out)' })), 'bevestiging: 12 deelnemers, knock-out');
await shot(A, '07-import-bevestigen');
await A.locator('.tafel .dlg button', { hasText: 'Importeren' }).click();
ok(await zie(A.locator('.tafel .toast.show', { hasText: 'Back-up geïmporteerd (12 spelers)' }), 10000), 'back-up geïmporteerd');
ok(await zie(A.locator('button.bcard[data-bord]')), 'de knock-out gaat verder waar de offline app was');
await shot(A, '08-geimporteerd');
const k = await stand(KERST);
ok(k.stand.players.length === 12 && !/"p\d+"/.test(JSON.stringify(k.stand)), 'stand opgeslagen, alle spelers met een persoon-id');
ok(Object.values(k.stand.ko.m).filter((m) => m.winner).length === offlineWinnaars, `alle ${offlineWinnaars} uitslagen overgenomen`);
const { data: kt } = await db.from('toernooien').select('naam').eq('id', KERST).single();
ok(k.stand.name === kt.naam, `stand heeft de naam van dit toernooi (${kt.naam})`);
ok(k.stand.players.every((p) => online.state.players.some((q) => q.id === p.id && q.name === p.name)), 'bestaande spelers op naam herkend (dezelfde personen als in het clubkampioenschap)');
const { data: ins } = await db.from('inschrijvingen').select('persoon_id, status, aanwezig_op').eq('toernooi_id', KERST);
ok(k.stand.players.every((p) => ins.some((i) => i.persoon_id === p.id && i.status === 'aangemeld' && i.aanwezig_op)), 'alle spelers ingeschreven en aanwezig');
const { data: t } = await db.from('toernooien').select('status').eq('id', KERST).single();
ok(t.status === 'bezig', 'toernooi staat op bezig');
await A.click('.tafel .tafelbalk button[title="Ongedaan maken"]');
ok(await zie(A.locator('.tafel .toast.show', { hasText: 'Ongedaan gemaakt: Back-up geïmporteerd' })) && await zie(A.locator('[data-aanwezig]')), 'import ongedaan gemaakt');
await A.click('.tafel .tafelbalk button[title="Opnieuw"]');
ok(await zie(A.locator('button.bcard[data-bord]')), 'en opnieuw uitgevoerd');

console.log('Uitloggen wist de bewaarde gegevens');
await A.click('button:has-text("Uitloggen")');
await A.waitForURL('**/inloggen');
ok(await wacht(() => A.evaluate(async () => (await (await caches.open('dt-paginas-v2')).keys()).length === 0 && !Object.keys(localStorage).some((x) => x.startsWith('wedstrijdtafel.')))), 'bewaarde pagina\'s en standen van dit apparaat gewist');

await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
