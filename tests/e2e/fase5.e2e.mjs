// End-to-end test fase 5: sponsoren en logo's. De organisator stelt een organisatielogo in, bouwt een
// sponsorbibliotheek op, kiest per toernooi sponsoren met hoofdsponsor, sponsorbalk, sponsorscherm en thema.
// Een tv (zonder login) laat alles live zien. Ook: inschrijfpagina, poster, medewerker, kopiëren, telefoon.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/fase5.e2e.mjs [map-voor-screenshots]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import * as D from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
const LOGOS = fileURLToPath(new URL('../fixtures/logos/', import.meta.url));
const logo = (n) => path.join(LOGOS, n);
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const CLUB = '10000000-0000-4000-a000-000000000003', KERST = '10000000-0000-4000-a000-000000000004';

const mwSb = createClient(SB, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
await mwSb.auth.signInWithPassword({ email: 'medewerker@demo.nl', password: 'darts123' });
async function tafel(fn, label = 'Test') {
  const { data } = await mwSb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', CLUB).single();
  const st = data.stand; fn(st);
  if (st.phase === 'knockout') D.koRefresh(st);
  const r = await mwSb.rpc('stand_opslaan', { p_toernooi: CLUB, p_versie: data.versie, p_stand: st, p_label: label });
  if (r.error || !r.data.ok) throw new Error('opslaan mislukt');
  return st;
}

// gevaarlijke en verkeerde bestanden voor de controles
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'logos-'));
fs.writeFileSync(path.join(tmp, 'kwaad.svg'), '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>');
fs.writeFileSync(path.join(tmp, 'script.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
fs.writeFileSync(path.join(tmp, 'nep.png'), 'dit is geen plaatje');

const browser = await chromium.launch();
async function sessie(breed, hoog) {
  const ctx = await browser.newContext({ viewport: { width: breed, height: hoog }, locale: 'nl-NL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
  return { ctx, page };
}
async function login(page, email) {
  await page.goto(BASIS + '/inloggen');
  await page.fill('#email', email); await page.fill('#wachtwoord', 'darts123');
  await page.click('button:has-text("Inloggen")'); await page.waitForURL('**/dashboard');
}
async function zie(loc, ms = 8000) { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } }
async function wacht(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return Date.now() - t + 1; await new Promise((r) => setTimeout(r, 100)); } return 0; }
const shot = async (page, naam, vol = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png`, fullPage: vol }); };
/** Zijn alle afbeeldingen binnen deze locator echt geladen? */
const geladen = (loc) => loc.evaluateAll((els) => els.length > 0 && els.every((i) => i.complete && i.naturalWidth > 0));
const pagina = (page) => page.locator('.ps').getAttribute('data-pagina');
const melding = (page, tekst) => zie(page.locator('.melding-ok, .melding-fout', { hasText: tekst }));

const org = await sessie(1280, 900);
await login(org.page, 'organisator@demo.nl');

console.log('Organisatielogo');
async function logoProberen(bestand) {
  await org.page.goto(BASIS + '/account');
  await org.page.setInputFiles('#org-logo', bestand);
  await org.page.click('button:has-text("Logo opslaan")');
  await org.page.waitForURL(/[?&](ok|fout)=/);
}
await logoProberen(path.join(tmp, 'nep.png'));
ok(await melding(org.page, 'geen PNG, JPG, SVG of WebP'), 'nep-plaatje (tekstbestand met .png) geweigerd');
await logoProberen(path.join(tmp, 'kwaad.svg'));
ok(await melding(org.page, 'scripts of externe verwijzingen'), 'SVG met onload-script geweigerd');
await logoProberen(path.join(tmp, 'script.svg'));
ok(await melding(org.page, 'scripts of externe verwijzingen'), 'SVG met <script> geweigerd');
await logoProberen(logo('dc-de-pijl.png'));
ok(await melding(org.page, 'Organisatielogo opgeslagen'), 'organisatielogo (PNG) opgeslagen');
ok(await geladen(org.page.locator('[data-organisatielogo] img')), 'voorbeeld van het logo op de accountpagina');
ok(await geladen(org.page.locator('header a[href="/dashboard"] img')), 'logo linksboven in het menu');
await shot(org.page, '01-account-logo');

console.log('Sponsorbibliotheek');
await org.page.locator('nav a', { hasText: 'Sponsoren' }).click();
await org.page.waitForURL('**/sponsoren');
ok(await zie(org.page.locator('text=Nog geen sponsoren')), 'lege bibliotheek met uitleg');
const nieuw = [
  ['Bakkerij De Korrel', 'www.korrel.example', 'bakkerij-de-korrel.png'],
  ['Autobedrijf Snelweg', '', 'autobedrijf-snelweg.png'],
  ['Café De Roos', 'https://deroos.example/', 'cafe-de-roos.jpg'],
  ['Installatiebedrijf Vonk', '', 'installatiebedrijf-vonk.png'],
  ['Fietsenmaker Trap', '', 'fietsenmaker-trap.svg'],
  ['Drukkerij Inkt', '', 'drukkerij-inkt.svg'],
];
for (const [naam, web, bestand] of nieuw) {
  const f = org.page.locator('[data-sponsor-toevoegen]');
  await f.locator('#naam').fill(naam); await f.locator('#website').fill(web);
  await f.locator('#logo').setInputFiles(logo(bestand));
  await f.locator('button:has-text("Toevoegen")').click();
  await melding(org.page, `Sponsor ${naam} toegevoegd`);
}
ok(await org.page.locator('[data-sponsor]').count() === 6, '6 sponsoren toegevoegd (PNG, JPG en SVG)');
ok(await geladen(org.page.locator('[data-sponsor] img')), 'alle logo\'s zichtbaar');
ok(await zie(org.page.locator('[data-sponsor="Bakkerij De Korrel"] a[href="https://www.korrel.example/"]')), 'website zonder https:// wordt aangevuld');
// wijzigen: nieuwe naam en logo
const fiets = org.page.locator('[data-sponsor="Fietsenmaker Trap"]');
await fiets.locator('summary').click();
await fiets.locator('input[name="naam"]').fill('Fietsenmaker De Trapper');
await fiets.locator('input[type="file"]').setInputFiles(logo('autobedrijf-snelweg.png'));
await fiets.locator('button:has-text("Opslaan")').click();
ok(await melding(org.page, 'Fietsenmaker De Trapper bijgewerkt'), 'sponsor gewijzigd (naam en logo)');
ok(await zie(org.page.locator('[data-sponsor="Fietsenmaker De Trapper"] img[src$=".png"]')), 'nieuw logo staat erbij');
const drukkerij = org.page.locator('[data-sponsor="Drukkerij Inkt"]');
await drukkerij.locator('summary').click();
await drukkerij.locator('input[type="file"]').setInputFiles(path.join(tmp, 'script.svg'));
await drukkerij.locator('button:has-text("Opslaan")').click();
ok(await melding(org.page, 'scripts of externe verwijzingen'), 'ook bij wijzigen wordt een gevaarlijke SVG geweigerd');
await shot(org.page, '02-sponsoren', true);

console.log('Inschrijfpagina en poster');
const kerstSlug = await org.page.evaluate(async () => '');
await org.page.goto(`${BASIS}/toernooien/${KERST}`);
const inschrijfLink = await org.page.locator('a', { hasText: 'Pagina openen' }).first().getAttribute('href');
const anon = await sessie(430, 900);
await anon.page.goto(inschrijfLink.startsWith('http') ? inschrijfLink : BASIS + inschrijfLink);
ok(await geladen(anon.page.locator('img[data-organisatielogo]')), 'organisatielogo op de openbare inschrijfpagina');
await shot(anon.page, '03-inschrijfpagina');
await org.page.goto(`${BASIS}/toernooien/${KERST}/poster`);
ok(await geladen(org.page.locator('article img').first()), 'organisatielogo op de poster');
void kerstSlug;

console.log('Schermindeling: sponsoren, balk, sponsorscherm en thema');
await org.page.goto(`${BASIS}/toernooien/${CLUB}/scherm`);
const keuze = org.page.locator('[data-sponsorkeuze] li');
ok(await keuze.count() === 6, 'alle 6 sponsoren uit de bibliotheek om uit te kiezen');
for (const naam of ['Bakkerij De Korrel', 'Autobedrijf Snelweg', 'Café De Roos', 'Installatiebedrijf Vonk', 'Fietsenmaker De Trapper']) {
  await keuze.filter({ hasText: naam }).locator('input[name="sponsor"]').check();
}
await keuze.filter({ hasText: 'Café De Roos' }).locator('input[name="hoofdsponsor"]').check();
await org.page.fill('#wisseltijd', '5');
await org.page.check('input[name="sponsorbalk"]');
await org.page.selectOption('#sponsorbalk_stijl', 'wisselen');
await org.page.check('input[name="sponsorscherm"]');
await org.page.fill('#sponsorscherm_elke', '1');
await org.page.fill('#sponsorscherm_duur', '4');
await org.page.check('input[name="thema"][value="groen"]');
await org.page.locator('#accent').evaluate((e) => { e.value = '#ffcc00'; });
await org.page.click('button:has-text("Schermindeling opslaan")');
ok(await melding(org.page, 'Schermindeling opgeslagen'), 'schermindeling opgeslagen');
ok(await org.page.locator('[data-sponsorkeuze] input[name="sponsor"]:checked').count() === 5, '5 sponsoren aangevinkt');
ok(await org.page.locator('[data-sponsorkeuze] li', { hasText: 'Café De Roos' }).locator('input[name="hoofdsponsor"]').isChecked(), 'Café De Roos is hoofdsponsor');
ok(await org.page.locator('input[name="thema"][value="groen"]').isChecked() && await org.page.inputValue('#accent') === '#ffcc00', 'thema groen, toernooinaam geel');
// hoofdsponsor die niet aangevinkt is
await keuze.filter({ hasText: 'Drukkerij Inkt' }).locator('input[name="hoofdsponsor"]').check();
await org.page.click('button:has-text("Schermindeling opslaan")');
ok(await melding(org.page, 'Vink de hoofdsponsor ook aan'), 'hoofdsponsor moet ook aangevinkt zijn');
await org.page.goto(`${BASIS}/toernooien/${CLUB}/scherm`);
const link = (await org.page.locator('[data-schermlink]').innerText()).trim();
ok(await zie(org.page.frameLocator('iframe[data-voorbeeld-scherm]').locator('[data-sponsorbalk]')), 'voorbeeldweergave toont de sponsorbalk');
await shot(org.page, '04-schermindeling', true);

console.log('Publieksscherm met sponsoren');
const tv = await sessie(1920, 1080);
await tv.page.goto(link);
ok(await zie(tv.page.locator('[data-toernooinaam]')), 'scherm geopend');
ok(await geladen(tv.page.locator('[data-organisatielogo] img')), 'organisatielogo naast de toernooinaam');
ok(await zie(tv.page.locator('[data-hoofdsponsor="Café De Roos"]')) && await geladen(tv.page.locator('[data-hoofdsponsor] img')), 'hoofdsponsor altijd zichtbaar naast de toernooinaam');
ok(await tv.page.locator('[data-toernooinaam]').evaluate((e) => getComputedStyle(e).color) === 'rgb(255, 204, 0)', 'toernooinaam in de gekozen kleur');
ok(await tv.page.locator('.ps').getAttribute('data-thema') === 'groen', 'thema dartbord-groen');
ok(await tv.page.locator('[data-sponsorbalk="wisselen"] .ps-logo-tegel').count() === 5 && await geladen(tv.page.locator('[data-sponsorbalk] img')), 'sponsorbalk onderin met de 5 logo\'s');
await shot(tv.page, '05-scherm-met-sponsorbalk');
// wissel: welkom → sponsorscherm (4 s) → welkom
ok(await wacht(async () => (await pagina(tv.page)) === 'sponsoren', 9000) > 0, 'sponsorscherm komt tussendoor (elke wissel)');
const t0 = Date.now();
ok(await zie(tv.page.locator('[data-titel]', { hasText: 'Met dank aan onze sponsoren' })), 'kop "Met dank aan onze sponsoren"');
ok(await geladen(tv.page.locator('[data-sponsorscherm] img')) && await tv.page.locator('[data-sponsorscherm] .ps-sp-raster .ps-logo-tegel').count() === 4, 'hoofdsponsor groot, de andere 4 eronder');
const groot = await tv.page.locator('[data-sponsorscherm] .ps-sp-hoofd .ps-logo-tegel').boundingBox();
ok(groot && groot.height >= 250, `hoofdsponsor groot in beeld (${Math.round(groot?.height ?? 0)} px hoog)`);
await shot(tv.page, '06-sponsorscherm');
ok(await wacht(async () => (await pagina(tv.page)) === 'welkom', 8000) > 0, 'daarna terug naar de gewone pagina');
const duur = (Date.now() - t0) / 1000;
ok(duur > 2.5 && duur < 5.5, `sponsorscherm stond ${duur.toFixed(1)} s (ingesteld: 4 s)`);

console.log('Live wijzigen');
await org.page.selectOption('#sponsorbalk_stijl', 'schuiven');
await org.page.fill('#sponsorscherm_elke', '2');
await org.page.click('button:has-text("Schermindeling opslaan")');
await melding(org.page, 'Schermindeling opgeslagen');
ok(await wacht(async () => (await tv.page.locator('[data-sponsorbalk]').getAttribute('data-sponsorbalk')) === 'schuiven', 5000) > 0, 'balk schakelt live over op schuiven');
// 5 logo's passen naast elkaar in de balk: dan staat hij stil (bewegen met meer sponsoren: sponsorbalk.e2e.mjs)
ok(await wacht(async () => (await tv.page.locator('[data-sponsorbalk]').getAttribute('data-beweegt')) === 'nee', 3000) > 0
  && await tv.page.locator('.ps-band').count() === 0, '5 logo\'s passen: de doorlopende balk staat stil');

console.log('Knock-out: WR/VR met sponsorscherm elke 2e wissel');
await mwSb.rpc('toernooi_starten', { p_toernooi: CLUB, p_versie: 0 });
await tafel((s) => { D.poulesLoten(s, D.proposals(s.players.length, 6, 10, 2, 2)[0].sizes); s.phase = 'poolplay'; });
await tafel((s) => { for (const p of s.pools) p.ranking = [...p.players]; D.koGenerate(s); s.phase = 'knockout'; });
ok(await wacht(async () => ['W-0', 'L-0', 'nu', 'sponsoren'].includes(await pagina(tv.page)), 8000) > 0, 'scherm toont de knock-out');
const reeks = [];
await wacht(async () => { const p = await pagina(tv.page); if (reeks[reeks.length - 1] !== p) reeks.push(p); return reeks.length >= 9; }, 45000);
console.log('    volgorde: ' + reeks.join(' → '));
const zonder = reeks.filter((p) => p !== 'sponsoren');
const rond = ['W-0', 'L-0', 'nu'];
ok(zonder.every((p, i) => i === 0 || p === rond[(rond.indexOf(zonder[i - 1]) + 1) % 3]), 'gewone pagina\'s blijven in de volgorde WR → VR → nu en straks');
const tussen = reeks.map((p, i) => (p === 'sponsoren' ? i : -1)).filter((i) => i >= 0);
ok(tussen.length >= 2 && tussen.every((i, k) => k === 0 || i - tussen[k - 1] === 3), 'sponsorscherm precies na elke 2e wissel');
ok(await zie(tv.page.locator('[data-sponsorbalk]')) && await zie(tv.page.locator('[data-hoofdsponsor]')), 'sponsorbalk en hoofdsponsor blijven tijdens de knock-out in beeld');
await wacht(async () => (await pagina(tv.page)) === 'W-0', 25000);
await shot(tv.page, '07-knockout-met-sponsoren');

console.log('Medewerker');
const mw = await sessie(1280, 900);
await login(mw.page, 'medewerker@demo.nl');
await mw.page.goto(`${BASIS}/toernooien/${CLUB}/scherm`);
ok(await zie(mw.page.locator('text=Alleen de organisator kan de schermindeling wijzigen')), 'medewerker ziet de schermindeling, alleen-lezen');
ok(await mw.page.locator('[data-schermindeling] fieldset').getAttribute('disabled') !== null && await mw.page.locator('button:has-text("Schermindeling opslaan")').count() === 0, 'geen opslaan-knop voor de medewerker');
ok(await mw.page.locator('[data-sponsorkeuze] li').count() === 5, 'medewerker ziet alleen de 5 gekozen sponsoren (niet de hele bibliotheek)');
await mw.ctx.close();

console.log('Kopiëren');
await org.page.goto(`${BASIS}/toernooien/${CLUB}`);
await org.page.click('text=Kopiëren als nieuw toernooi');
await org.page.fill('#naam', 'Clubkampioenschap 2027'); await org.page.fill('#datum', '2027-12-12');
await org.page.click('button:has-text("Toernooi aanmaken")');
await org.page.waitForURL(/\/toernooien\/[0-9a-f-]{36}\?/);
const kopieId = org.page.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
await org.page.goto(`${BASIS}/toernooien/${kopieId}/scherm`);
ok(await org.page.locator('[data-sponsorkeuze] input[name="sponsor"]:checked').count() === 5, 'kopie heeft dezelfde 5 sponsoren');
ok(await org.page.locator('[data-sponsorkeuze] li', { hasText: 'Café De Roos' }).locator('input[name="hoofdsponsor"]').isChecked(), 'kopie heeft dezelfde hoofdsponsor');
ok(await org.page.locator('input[name="thema"][value="groen"]').isChecked() && await org.page.inputValue('#sponsorscherm_elke') === '2', 'kopie heeft dezelfde schermindeling');
const kopieLink = (await org.page.locator('[data-schermlink]').innerText()).trim();
ok(kopieLink !== link, 'maar een eigen schermlink');

console.log('Telefoon');
const tel = await sessie(390, 844);
await tel.page.goto(link);
ok(await zie(tel.page.locator('[data-toernooinaam]')), 'scherm met sponsoren op een telefoon');
ok(await tel.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'geen horizontaal scrollen');
await shot(tel.page, '08-telefoon');
await tel.ctx.close();

console.log('Verwijderen werkt door');
await org.page.goto(BASIS + '/sponsoren');
org.page.once('dialog', (d) => d.accept());
await org.page.locator('[data-sponsor="Autobedrijf Snelweg"] button:has-text("Verwijderen")').click();
ok(await melding(org.page, 'Autobedrijf Snelweg verwijderd'), 'sponsor verwijderd');
ok(await wacht(async () => (await tv.page.locator('[data-sponsorbalk] .ps-logo-tegel').count()) === 4, 6000) > 0, 'verdwijnt live uit de sponsorbalk (4 logo\'s; die passen, dus de balk staat stil)');
await org.page.goto(BASIS + '/account');
await org.page.click('button:has-text("Logo verwijderen")');
ok(await melding(org.page, 'Organisatielogo verwijderd'), 'organisatielogo verwijderd');
ok(await wacht(async () => (await tv.page.locator('[data-organisatielogo]').count()) === 0, 6000) > 0, 'logo verdwijnt live van het scherm');

await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
