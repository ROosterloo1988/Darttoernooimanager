// End-to-end test fase 3: wedstrijdtafel. Twee tablets (organisator en medewerker) spelen samen het
// Clubkampioenschap: inschrijving sluiten (alleen aanwezigen), poules kiezen en aanpassen, eindstanden,
// knock-out met borden en tellers, ongedaan maken, afdrukken, back-up en afronden naar de historie.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/fase3.e2e.mjs [map-voor-screenshots]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const CLUB = '10000000-0000-4000-a000-000000000003';
const URL_TAFEL = `${BASIS}/toernooien/${CLUB}/wedstrijdtafel`;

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
async function wacht(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; }
const shot = async (page, naam) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png`, fullPage: true }); };
const tab = (page, naam) => page.locator('.tafel .subnav .tab', { hasText: naam }).first().click();
const bevestig = (page, knop) => page.locator('.tafel .dlg button', { hasText: knop }).click();
const versie = async (page) => +(await page.locator('.tafel').getAttribute('data-versie'));
async function rustig(page) { await wacht(async () => !(await page.locator('.tafel .live').innerText()).includes('opslaan')); }

const org = await sessie();
const mw = await sessie(1024, 768);
await login(org.page, 'organisator@demo.nl');
await login(mw.page, 'medewerker@demo.nl');

console.log('Inschrijving sluiten');
await org.page.goto(URL_TAFEL);
await mw.page.goto(URL_TAFEL);
ok(await zie(org.page.locator('a[aria-current="page"]', { hasText: 'Wedstrijdtafel' })), 'tab Wedstrijdtafel in het toernooimenu');
ok(await wacht(async () => (await org.page.locator('[data-aanwezig]').getAttribute('data-aanwezig')) === '12'), '12 spelers aanwezig (van 24 aangemeld)');
ok(await zie(org.page.locator('.tafel .live.aan')) && await zie(mw.page.locator('.tafel .live.aan')), 'beide tablets live verbonden');
await shot(org.page, '01-inschrijving-sluiten');
await org.page.click('button:has-text("Inschrijving sluiten")');
ok(await zie(org.page.locator('.tafel .dlg', { hasText: 'Alleen zij komen in de poules' })), 'bevestiging noemt dat alleen aanwezigen meedoen');
ok(await zie(org.page.locator('.tafel .dlg', { hasText: '12 aangemelde spelers zijn nog niet ingecheckt' })), 'waarschuwing voor 12 niet ingecheckte spelers');
await bevestig(org.page, 'Sluiten en poules maken');
await tab(org.page, 'Poules');
ok(await zie(org.page.locator('h2', { hasText: 'Voorstellen voor 12 deelnemers op 6 borden' })), 'voorstellen voor 12 deelnemers op 6 borden');
ok(await wacht(async () => (await mw.page.locator('.tafel .subnav .tab', { hasText: 'Deelnemers' }).innerText()).includes('12')), 'tablet 2 (medewerker) ziet live dat de inschrijving gesloten is');
await shot(org.page, '02-voorstellen');

console.log('Poule-indeling');
const eerste = org.page.locator('[data-voorstel]').first();
const sleutel = await eerste.getAttribute('data-voorstel');
await eerste.locator('button', { hasText: 'Kies dit voorstel' }).click();
ok(await zie(org.page.locator('[data-poule]')), `voorstel ${sleutel} gekozen, poules geloot`);
const aantal = async (p, i) => p.locator('[data-poule]').nth(i).locator('.chip').count();
const voorA = await aantal(org.page, 0), voorB = await aantal(org.page, 1);
const chipNaam = await org.page.locator('[data-poule]').nth(0).locator('.chip').first().innerText();
await org.page.locator('[data-poule]').nth(0).locator('.chip').first().click();
ok(await zie(org.page.locator('.warn', { hasText: 'Geselecteerd: ' + chipNaam })), 'speler aangetikt');
await org.page.locator('[data-poule]').nth(1).locator('.poolh h3').click();
ok(await wacht(async () => (await aantal(org.page, 0)) === voorA - 1 && (await aantal(org.page, 1)) === voorB + 1), `${chipNaam} verplaatst naar poule B (tikken)`);
ok(await wacht(async () => (await mw.page.locator('.tafel .undolbl').innerText()).includes(chipNaam + ' naar poule B')), 'tablet 2 ziet de laatste stap live');
// slepen: speler uit B terug naar A
const sleep = org.page.locator('[data-poule]').nth(1).locator('.chip', { hasText: chipNaam });
const doel = org.page.locator('[data-poule]').nth(0);
const bs = await sleep.boundingBox(), bd = await doel.boundingBox();
await org.page.mouse.move(bs.x + bs.width / 2, bs.y + bs.height / 2); await org.page.mouse.down();
await org.page.mouse.move(bs.x + 40, bs.y + 40, { steps: 5 });
await org.page.mouse.move(bd.x + bd.width / 2, bd.y + bd.height - 20, { steps: 8 }); await org.page.mouse.up();
ok(await wacht(async () => (await aantal(org.page, 0)) === voorA && (await aantal(org.page, 1)) === voorB), `${chipNaam} teruggesleept naar poule A`);
await rustig(org.page);
await org.page.click('button:has-text("Indeling vastzetten en starten")');
ok(await zie(org.page.locator('h2', { hasText: 'Poules en speelvolgorde' })), 'indeling vastgezet, speelvolgorde met tellers zichtbaar');
const schema = await org.page.locator('.sched li').count();
ok(schema > 0 && (await org.page.locator('.sched li .tl').first().innerText()).includes('Teller'), `${schema} poulewedstrijden met teller`);
await shot(org.page, '03-speelvolgorde');

console.log('Afdrukken poulefase');
await org.page.click('button:has-text("Briefjes afdrukken")');
ok(await zie(org.page.locator('[data-voorbeeld="poolSlips"]')), 'afdrukvoorbeeld wedstrijdbriefjes');
ok(await org.page.locator('[data-voorbeeld] .pr-slip').count() === schema, `${schema} briefjes, net zoveel als wedstrijden`);
ok((await org.page.locator('[data-voorbeeld] .pr-slip').first().innerText()).includes('Teller / schrijver'), 'briefje met teller');
await shot(org.page, '04-afdrukvoorbeeld');
await org.page.click('button:has-text("← Terug")');

console.log('Eindstanden (twee tablets tegelijk)');
await tab(org.page, 'Eindstanden'); await tab(mw.page, 'Eindstanden');
const poules = await org.page.locator('[data-eindstand]').count();
for (let i = 0; i < poules; i++) {
  const p = (i % 2 ? mw : org).page;   // poules om en om op de andere tablet invullen
  const kaart = p.locator('[data-eindstand]').nth(i);
  await zie(kaart);
  const n = await kaart.locator('.rk').count();
  for (let k = 0; k < n - 1; k++) {
    await kaart.locator('.rk:not(.placed)').first().click();
    await wacht(async () => (await kaart.locator('.rk.placed').count()) >= k + 1);
  }
}
await rustig(org.page); await rustig(mw.page);
ok(await wacht(async () => (await org.page.locator('[data-eindstand] .pill.ok').count()) === poules, 10000), `alle ${poules} poules afgerond, ook die op de andere tablet`);
ok(await wacht(async () => (await mw.page.locator('[data-eindstand] .pill.ok').count()) === poules, 10000), 'tablet 2 ziet ook alle poules afgerond');
ok((await versie(org.page)) === (await versie(mw.page)), 'beide tablets op dezelfde versie');
await shot(org.page, '05-eindstanden');

console.log('Knock-out');
await org.page.click('button:has-text("Naar knock-out indeling")');
await org.page.click('button:has-text("Knock-out schema maken")');
ok(await zie(org.page.locator('[data-schema="W"]')), 'winnaarsronde gemaakt');
ok(await zie(org.page.locator('.check', { hasText: 'Controle indeling' })), 'controle van de indeling zichtbaar');
ok(await org.page.locator('.check.warnbox').count() === 0, 'geen waarschuwingen in de indeling');
await shot(org.page, '06-knockout');
await tab(org.page, 'Overzicht');
const bordKnoppen = org.page.locator('button.bcard[data-bord]');
ok(await zie(bordKnoppen), 'wedstrijden staan op de borden');
ok((await bordKnoppen.first().innerText()).includes('Teller:'), 'bord toont teller');
await shot(org.page, '07-borden');

console.log('Uitslag, ongedaan maken en opnieuw');
await bordKnoppen.first().click();
const titel = await org.page.locator('.tafel .dlg h3').innerText();
const winnaar = (await org.page.locator('.tafel .dlg .winbtn').first().innerText()).split('\n')[0];
await org.page.locator('.tafel .dlg .winbtn').first().click();
ok(await zie(org.page.locator('.tafel .toast.show', { hasText: winnaar + ' wint' })), `${winnaar} wint (${titel})`);
await rustig(org.page);
await org.page.locator('.tafel .toast.show button', { hasText: 'Ongedaan maken' }).click();
ok(await zie(org.page.locator('.tafel .toast.show', { hasText: 'Ongedaan gemaakt: Winnaar ' + winnaar })), 'uitslag ongedaan gemaakt via de melding');
await rustig(org.page);
ok(await wacht(async () => !(await mw.page.locator('.tafel .undolbl').innerText()).includes('Winnaar ' + winnaar)), 'ook op tablet 2 ongedaan');
await mw.page.click('.tafel .tafelbalk button[title="Opnieuw"]');
ok(await zie(mw.page.locator('.tafel .toast.show', { hasText: 'Opnieuw uitgevoerd: Winnaar ' + winnaar })), 'tablet 2 voert de uitslag opnieuw uit');
await rustig(mw.page);

console.log('Alle wedstrijden spelen');
await tab(mw.page, 'Briefjes');
let gespeeld = 1;
for (let g = 0; g < 80; g++) {
  const p = (g % 3 === 2 ? mw : org).page;
  if (p === org.page) await tab(org.page, 'Overzicht');
  await rustig(org.page); await rustig(mw.page);
  // de andere tablet was net eerder met dezelfde uitslag: venster "Winnaar wijzigen?" sluiten
  for (const q of [org.page, mw.page]) if (await q.locator('.tafel .dlg[aria-label="Winnaar wijzigen?"]').count()) await q.keyboard.press('Escape');
  if (await org.page.locator('[data-afronden]').count()) break;
  // medewerker gebruikt de briefjes-lijst, organisator de bordkaarten
  const knop = p === mw.page ? mw.page.locator('[data-briefje] button', { hasText: 'Uitslag' }) : org.page.locator('button.bcard[data-bord]');
  // staat er nog een uitslagvenster open (bijv. later verschenen), gebruik dat dan eerst
  if (!(await p.locator('.tafel .dlg .winbtn').count())) {
    if (!(await wacht(async () => (await knop.count()) > 0, 4000))) { await tab(org.page, 'Overzicht'); continue; }
    // een melding of sluitend venster kan de knop heel even bedekken: dan volgende ronde opnieuw
    if (await knop.first().click({ timeout: 5000 }).then(() => false, () => true)) continue;
    if (!(await zie(p.locator('.tafel .dlg .winbtn'), 3000))) continue;
  }
  if (await p.locator('.tafel .dlg .winbtn').nth(g % 2).click({ timeout: 5000 }).then(() => false, () => true)) continue;
  await p.locator('.tafel .dlg .winbtn').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  gespeeld++;
}
await tab(org.page, 'Overzicht');
ok(await zie(org.page.locator('h3', { hasText: 'Alle wedstrijden zijn gespeeld' }), 10000), `alle knock-outwedstrijden gespeeld (${gespeeld} uitslagen ingevoerd)`);
ok(await zie(org.page.locator('.champ', { hasText: 'Winnaar' })), 'winnaar winnaarsronde getoond');
await shot(org.page, '08-afgerond');
await tab(org.page, 'Knock-out');
const kampioen = (await org.page.locator('[data-schema="W"] .champ b').first().innerText()).trim();
ok(kampioen.length > 1, `kampioen winnaarsronde: ${kampioen}`);
await shot(org.page, '09-schema');

console.log('Afdrukken en back-up');
await tab(org.page, 'Afdrukken');
await org.page.click('button:has-text("Schema winnaarsronde")');
ok(await zie(org.page.locator('[data-voorbeeld="bracketW"] .pr-champ', { hasText: kampioen })), 'afdrukbaar schema met kampioen');
await org.page.click('button:has-text("← Terug")');
await tab(org.page, 'Beheer');
ok(await zie(org.page.locator('[data-geschiedenis] li', { hasText: 'Winnaar' })) && (await org.page.locator('[data-geschiedenis] li').count()) === 15, 'geschiedenis met de laatste 15 stappen');
const [download] = await Promise.all([org.page.waitForEvent('download'), org.page.click('button:has-text("Back-up exporteren")')]);
const pad = await download.path();
const backup = JSON.parse(fs.readFileSync(pad, 'utf8'));
ok(download.suggestedFilename().startsWith('clubkampioenschap-backup-') && backup.app === 'darttoernooi' && backup.v === 1 && backup.state.v === 1 && backup.state.players.length === 12,
  'back-up in het formaat van de offline app (app, v1, 12 spelers)');

console.log('Afronden naar de historie');
// een tablet kan nog een uitslagvenster open hebben van een wedstrijd die de andere tablet al afhandelde: sluiten
for (const q of [org.page, mw.page]) for (let k = 0; k < 3 && await q.locator('.tafel .dlg').count(); k++) await q.keyboard.press('Escape');
await tab(mw.page, 'Overzicht');
await mw.page.click('[data-afronden]');
await bevestig(mw.page, 'Afronden');
ok(await zie(mw.page.locator('.tafel .toast.show', { hasText: '12 resultaten staan in de historie' })), 'medewerker rondt af: 12 resultaten');
await org.page.goto(`${BASIS}/historie/${CLUB}`);
ok(await zie(org.page.locator('text=🏆 Winnaar: ' + kampioen)), 'historie toont de winnaar');
ok(await zie(org.page.locator('.tafel [data-schema="W"]')), 'historie toont het knock-outschema');
ok(await org.page.locator('.tafel [data-schema="W"] button').count() === 0, 'schema in de historie is alleen-lezen');
await shot(org.page, '10-historie');
await org.page.goto(`${BASIS}/toernooien/${CLUB}`);
ok(await zie(org.page.locator('main', { hasText: 'Afgerond' })), 'toernooi staat op afgerond');

console.log('Telefoon');
const tel = await sessie(390, 844);
await login(tel.page, 'organisator@demo.nl');
await tel.page.goto(URL_TAFEL);
await tel.page.locator('.tafel .subnav .tab', { hasText: 'Knock-out' }).click();
ok(await zie(tel.page.locator('[data-schema="W"]')), 'wedstrijdtafel werkt op een telefoon');
const breedte = await tel.page.evaluate(() => document.documentElement.scrollWidth);
ok(breedte <= 400, `geen horizontaal scrollen van de pagina op een telefoon (${breedte}px)`);
await shot(tel.page, '11-telefoon');

await browser.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
