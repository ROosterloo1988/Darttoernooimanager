// End-to-end test fase 14: de naam Flightboard, logo en tagline op alle plekken.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/merk.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SHOTS = process.argv[2] || null;
const TAGLINE = 'Elke pijl, elk bord, live.';
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const CLUB = '10000000-0000-4000-a000-000000000003';

const browser = await chromium.launch();
async function sessie(breed = 1180, hoog = 820) {
  const ctx = await browser.newContext({ viewport: { width: breed, height: hoog }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
  page.on('dialog', (d) => d.accept());
  return { ctx, page };
}
async function zie(loc, ms = 8000) { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } }
const shot = async (page, naam) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png` }); };
const geladen = (page, sel) => page.locator(sel).first().evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false);

console.log('Inloggen en registreren: logo met tagline');
const org = await sessie();
for (const pad of ['/inloggen', '/registreren']) {
  await org.page.goto(BASIS + pad);
  const logo = org.page.locator('[data-merk="logo"]');
  ok(await zie(logo) && (await logo.innerText()).includes('Flightboard') && (await logo.innerText()).includes(TAGLINE), `${pad}: logo met naam en tagline boven het formulier`);
  ok(await geladen(org.page, '[data-merk="logo"] img'), `${pad}: icoon geladen`);
}
await shot(org.page, '01-registreren');
ok((await org.page.title()).includes('Flightboard'), 'tabbladtitel bevat Flightboard');

console.log('Meta, Open Graph en manifests');
await org.page.goto(BASIS + '/inloggen');
const meta = (sel) => org.page.locator(sel).getAttribute('content');
ok((await meta('meta[name="description"]'))?.startsWith('Flightboard – ' + TAGLINE), 'meta description met tagline');
const og = await meta('meta[property="og:image"]');
ok(/\/merk\/flightboard-logo-donker\.png$/.test(og ?? '') && /^https?:\/\//.test(og ?? ''), 'og:image is flightboard-logo-donker.png (absolute URL)');
ok((await meta('meta[property="og:title"]'))?.includes(TAGLINE) && (await meta('meta[property="og:description"]'))?.includes(TAGLINE), 'og:title en og:description');
const ogBeeld = await fetch(BASIS + '/merk/flightboard-logo-donker.png');
ok(ogBeeld.ok && ogBeeld.headers.get('content-type')?.includes('image/png'), 'og-afbeelding is bereikbaar zonder inloggen');
const man = await (await fetch(BASIS + '/manifest.webmanifest')).json();
ok(man.id === '/dashboard' && man.name === 'Flightboard' && man.description === 'Flightboard – Elke pijl, elk bord, live. Darttoernooien organiseren: inschrijven, poules, knock-out, live scores.', 'manifest: naam en omschrijving');
const bordMan = await (await fetch(BASIS + '/bord/manifest.webmanifest')).json();
ok(bordMan.id === '/bord' && bordMan.name === 'Flightboard Scorebord' && bordMan.short_name === 'Scorebord' && bordMan.description?.includes(TAGLINE), 'manifest Scorebord-app: eigen id en naam');
ok(bordMan.related_applications?.[0]?.platform === 'webapp' && bordMan.related_applications[0].url.endsWith('/manifest.webmanifest') && bordMan.prefer_related_applications === false, 'Scorebord-app verwijst naar de beheer-app (om die te herkennen)');
ok(bordMan.scope === '/bord' && bordMan.icons.every((i) => i.src.startsWith('/scorebord-')), 'Scorebord-app: eigen bereik en eigen iconen');
for (const ic of bordMan.icons) ok((await fetch(BASIS + ic.src)).ok, `icoon ${ic.src} bereikbaar`);
for (const ic of ['/icoon.svg', '/icoon-192.png', '/icoon-512.png', '/icoon-512-maskable.png', '/icoon-180.png', '/favicon.ico']) {
  const r = await fetch(BASIS + ic);
  ok(r.ok, `icoon ${ic} bereikbaar`);
}
const sw = await (await fetch(BASIS + '/sw.js')).text();
ok(sw.includes('const VERSIE = "v2"'), 'service worker: nieuwe cacheversie');
const offline = await (await fetch(BASIS + '/offline.html')).text();
ok(offline.includes('<title>Geen verbinding · Flightboard</title>') && offline.includes('dt-paginas-v2'), 'offlinepagina: nieuwe naam en cache');

console.log('Beheeromgeving: kopbalk');
await org.page.fill('#email', 'organisator@demo.nl'); await org.page.fill('#wachtwoord', 'darts123');
await org.page.click('button:has-text("Inloggen")'); await org.page.waitForURL('**/dashboard');
const kop = org.page.locator('header a[href="/dashboard"]').first();
ok(await geladen(org.page, 'header a[href="/dashboard"] img[src="/merk/flightboard-icoon.svg"]'), 'Flightboard-icoon in de kopbalk');
ok((await kop.getAttribute('aria-label'))?.startsWith('Flightboard') && (await kop.innerText()).includes('Dartclub De Pijl'), 'kopbalk: Flightboard en de organisatie');
ok((await org.page.title()).includes('Flightboard'), 'titel dashboard');
await shot(org.page, '02-dashboard');

console.log('Openbare inschrijfpagina: voetregel');
await org.page.goto(`${BASIS}/toernooien/${CLUB}`);
const inschrijflink = (await org.page.locator('[data-inschrijflink]').innerText()).trim();
{
  const { ctx, page } = await sessie(390, 844);
  await page.goto(inschrijflink);
  const voet = page.locator('[data-merk="voet"]');
  ok(await zie(voet) && (await voet.innerText()).includes('Mogelijk gemaakt door Flightboard'), '"Mogelijk gemaakt door Flightboard" onderaan');
  ok(await zie(page.locator('h1', { hasText: 'Clubkampioenschap' })), 'toernooinaam blijft de kop');
  await shot(page, '03-inschrijfpagina');
  await ctx.close();
}

console.log('Publieksscherm: klein logo, per toernooi aan/uit');
await org.page.goto(`${BASIS}/toernooien/${CLUB}/scherm`);
const schermlink = (await org.page.locator('[data-schermlink]').innerText()).trim();
const tv = await sessie(1600, 900);
await tv.page.goto(schermlink);
ok(await zie(tv.page.locator('[data-toernooinaam]', { hasText: 'Clubkampioenschap' })), 'scherm geladen');
ok(await zie(tv.page.locator('[data-flightboard]')), 'Flightboard-logo staat standaard aan');
const maat = async (sel) => tv.page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
ok((await maat('[data-flightboard]')) < (await maat('[data-toernooinaam]')) / 2, 'logo is duidelijk kleiner dan de toernooinaam');
await shot(tv.page, '04-publieksscherm');
const vink = org.page.locator('input[name=flightboard_logo]');
ok(await vink.isChecked(), 'instelling "Flightboard-logo" staat aan');
await vink.uncheck();
await org.page.click('button:has-text("Schermindeling opslaan")');
ok(await zie(org.page.locator('.melding-ok', { hasText: 'Schermindeling opgeslagen' })), 'uitgezet en opgeslagen');
ok(!(await org.page.locator('input[name=flightboard_logo]').isChecked()), 'instelling blijft uit na opslaan');
let weg = false;
for (let i = 0; i < 30 && !weg; i++) { await tv.page.waitForTimeout(500); weg = (await tv.page.locator('[data-flightboard]').count()) === 0; }
if (!weg) { await tv.page.reload(); await zie(tv.page.locator('[data-toernooinaam]')); weg = (await tv.page.locator('[data-flightboard]').count()) === 0; }
ok(weg, 'logo verdwijnt van het scherm');
await org.page.locator('input[name=flightboard_logo]').check();
await org.page.click('button:has-text("Schermindeling opslaan")');
ok(await zie(org.page.locator('.melding-ok', { hasText: 'Schermindeling opgeslagen' })), 'weer aangezet');
await tv.ctx.close();

console.log('Bordtablet: icoon op het koppel- en wachtscherm');
{
  const { ctx, page } = await sessie(800, 1280);
  await page.goto(BASIS + '/bord');
  const cdp = await ctx.newCDPSession(page);
  const app = await cdp.send('Page.getAppManifest');
  ok(app.url.endsWith('/bord/manifest.webmanifest'), 'bordpagina gebruikt het manifest van de Scorebord-app');
  const inst = await cdp.send('Page.getInstallabilityErrors');
  ok(inst.installabilityErrors.length === 0, 'Scorebord-app is installeerbaar' + (inst.installabilityErrors.length ? ': ' + JSON.stringify(inst.installabilityErrors) : ''));
  ok((await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'))?.includes('/scorebord-180.png'), 'eigen beginschermicoon voor iPad');
  const tip = page.locator('[data-scorebord-installeren="tip"]');
  ok(await zie(tip) && (await tip.innerText()).includes('Verwijder dan eerst de Flightboard-beheerapp'), 'zonder installatievraag: tip via het browsermenu, met uitleg over de beheerapp');
  // Chrome biedt de installatie aan: knop verschijnt en opent de vraag van de browser
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => { window.__gevraagd = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });
  const knop = page.locator('[data-scorebord-installeren="knop"] button');
  ok(await zie(knop) && (await knop.innerText()).includes('Scorebord-app installeren'), 'knop "Scorebord-app installeren" op het koppelscherm');
  await knop.click();
  ok(await page.waitForFunction(() => window.__gevraagd === true, null, { timeout: 3000 }).then(() => true, () => false), 'knop opent de installatievraag van de browser');
  ok(await page.locator('[data-scorebord-installeren="knop"]').count() === 0, 'knop verdwijnt na de vraag');
  // weergavemodus nabootsen (Chromium kan display-mode niet emuleren): matchMedia aanpassen vóór het laden
  const inModus = async (m) => {
    const c = await browser.newContext({ viewport: { width: 800, height: 1280 }, locale: 'nl-NL' });
    await c.addInitScript((m) => { const echt = window.matchMedia.bind(window); window.matchMedia = (q) => { const r = /display-mode:\s*([a-z-]+)/.exec(q); return r ? { matches: r[1] === m, media: q, addEventListener() {}, removeEventListener() {} } : echt(q); }; }, m);
    const pg = await c.newPage(); await pg.goto(BASIS + '/bord'); await zie(pg.locator('[data-koppelscherm]')); await pg.waitForTimeout(500);
    return { c, pg };
  };
  {
    const { c, pg } = await inModus('standalone');
    ok(await zie(pg.locator('[data-scorebord-installeren="beheer-app"]', { hasText: 'beheerapp' })), 'in de beheer-app: uitleg om /bord in Chrome te openen');
    await shot(pg, '06-bord-in-beheerapp');
    await c.close();
  }
  {
    // in Chrome, terwijl de beheer-app op de tablet staat (de browser meldt die via getInstalledRelatedApps)
    const c = await browser.newContext({ viewport: { width: 800, height: 1280 }, locale: 'nl-NL' });
    await c.addInitScript(() => { navigator.getInstalledRelatedApps = async () => [{ platform: 'webapp', url: location.origin + '/manifest.webmanifest' }]; });
    const pg = await c.newPage(); pg.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
    await pg.goto(BASIS + '/bord');
    const blok = pg.locator('[data-scorebord-installeren="beheer-app"]');
    ok(await zie(blok) && (await blok.innerText()).includes('Op deze tablet staat de Flightboard-beheerapp') && (await blok.innerText()).includes('Verwijderen'), 'beheerapp op de tablet: uitleg om die te verwijderen');
    await shot(pg, '07-beheerapp-aanwezig');
    await c.close();
  }
  {
    const { c, pg } = await inModus('fullscreen');
    ok(await pg.locator('[data-scorebord-installeren]').count() === 0, 'als Scorebord-app: geen installatie-uitleg');
    await c.close();
  }
  ok(await zie(page.locator('[data-koppelscherm]')) && await geladen(page, '[data-koppelscherm] img[src="/merk/flightboard-scorebord.svg"]') && (await page.locator('[data-merk="scorebord"]').innerText()).includes('Flightboard Scorebord'), 'Scorebord-icoon en -naam op het koppelscherm');
  await shot(page, '05-bordtablet');
  await ctx.close();
}

await org.ctx.close();
await browser.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
