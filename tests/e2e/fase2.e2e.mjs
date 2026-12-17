// End-to-end test fase 2: inschrijfpagina, mails, wachtlijst, inschrijvingenlijst, inchecken (ook realtime tussen twee tablets).
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000 met MAILPIT_URL ingesteld.
// Gebruik: node tests/e2e/fase2.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const MAILPIT = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const KERST = '10000000-0000-4000-a000-000000000004', CLUB = '10000000-0000-4000-a000-000000000003';

const browser = await chromium.launch();
async function sessie(breed = 1180, hoog = 820) {
  const ctx = await browser.newContext({ viewport: { width: breed, height: hoog }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
  page.on('dialog', (d) => d.accept());
  return { ctx, page };
}
async function login(page, email) {
  await page.goto(BASIS + '/inloggen');
  await page.fill('#email', email); await page.fill('#wachtwoord', 'darts123');
  await page.click('button:has-text("Inloggen")');
  await page.waitForURL('**/dashboard');
}
async function zie(loc, ms = 8000) { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } }
const tekst = async (page) => (await page.locator('main').innerText()).replace(/ /g, ' ');
const shot = async (page, naam) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png`, fullPage: true }); };
async function mailAan(adres, onderwerp) {
  for (let i = 0; i < 30; i++) {
    const r = await (await fetch(MAILPIT + '/api/v1/messages')).json();
    const m = r.messages?.find((x) => x.To?.some((t) => t.Address === adres) && (!onderwerp || x.Subject.includes(onderwerp)));
    if (m) return (await fetch(MAILPIT + '/api/v1/message/' + m.ID)).json();
    await new Promise((res) => setTimeout(res, 300));
  }
  return null;
}
await fetch(MAILPIT + '/api/v1/messages', { method: 'DELETE' });

console.log('Organisator: inschrijflink en QR');
const org = await sessie();
await login(org.page, 'organisator@demo.nl');
await org.page.goto(`${BASIS}/toernooien/${KERST}`);
ok(await zie(org.page.locator('text=16 aangemeld (van 16)')), 'aantallen op het overzicht');
ok(await org.page.locator('svg').count() > 0 && await zie(org.page.locator('[aria-label="QR-code naar de inschrijfpagina"] svg')), 'QR-code getoond');
const link = (await org.page.locator('[data-inschrijflink]').innerText()).trim();
ok(new RegExp('^' + BASIS + '/[a-z0-9-]+$').test(link), 'openbare (korte) inschrijflink');
await shot(org.page, '01-overzicht');
await org.page.click('text=Poster met QR-code afdrukken');
ok(await zie(org.page.locator('text=Scan en schrijf je in!')), 'poster met QR-code');
await shot(org.page, '02-poster');

console.log('Speler schrijft zich in (telefoon)');
{
  const { ctx, page } = await sessie(390, 844);
  await page.goto(link);
  const t = await tekst(page);
  ok(t.includes('Kersttoernooi') && t.includes('Dartclub De Pijl') && t.includes('Inschrijfgeld € 5,00'), 'naam, organisatie en inschrijfgeld');
  ok(t.includes('Het toernooi is vol'), 'meldt dat het toernooi vol is');
  await shot(page, '03-inschrijfpagina-telefoon');
  await page.fill('#naam', 'Wim Wachtlijst'); await page.fill('#email', 'wim@voorbeeld.nl'); await page.fill('#telefoon', '06 1234 5678');
  await page.check('input[name=akkoord]');
  await page.click('button:has-text("Op de wachtlijst")');
  await page.waitForURL('**/bedankt**');
  ok(await zie(page.locator('text=Je staat op plek 3 van de wachtlijst')), 'bevestigingspagina: wachtlijst plek 3');
  ok(await zie(page.locator('text=Je ontvangt een bevestiging per mail')), 'mail verstuurd');
  await shot(page, '04-bedankt');
  const mail = await mailAan('wim@voorbeeld.nl', 'Wachtlijst');
  ok(mail && mail.Text.includes('plek 3') && mail.Text.includes('/afmelden/'), 'wachtlijstmail met afmeldlink');
  ok(mail && mail.ReplyTo?.[0]?.Address === 'organisator@demo.nl', 'antwoorden gaat naar de organisator');
  ok(mail && /\r?\n\r?\n/.test(mail.Text) && /\n(maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag) \d/.test(mail.Text), 'tekstversie: alinea\'s en regels netjes gescheiden');
  ok(mail && mail.From?.Name && !/Flightboard|Darttoernooi/.test(mail.From.Name) && mail.Text.includes('Je ontvangt deze mail omdat'), `afzender is de organisatie ("${mail?.From?.Name}"), met reden van de mail`);
  ok(mail && mail.Text.includes('Flightboard · Elke pijl, elk bord, live.') && mail.HTML.includes('Elke pijl, elk bord, live.'), 'Flightboard-tagline in de voettekst van de mail');
  // dubbele naam
  await page.goto(link);
  await page.fill('#naam', 'wim wachtlijst'); await page.fill('#email', 'x@voorbeeld.nl'); await page.check('input[name=akkoord]');
  await page.click('button:has-text("Op de wachtlijst")');
  ok(await zie(page.locator('text=al iemand met de naam')), 'dubbele naam geweigerd met uitleg');
  await ctx.close();
}

console.log('Inschrijvingenlijst: filters, zoeken, betalen, afmelden → doorschuiven');
await org.page.goto(`${BASIS}/toernooien/${KERST}/inschrijvingen`);
let t = await tekst(org.page);
ok(/16 aangemeld\s*\/ 16, 11 betaald, 0 aanwezig, 3 wachtlijst/.test(t), 'aantallen bovenaan: "16 aangemeld / 16, 11 betaald, 0 aanwezig, 3 wachtlijst"');
await org.page.click('nav[aria-label="Filter op status"] >> text=Niet betaald');
await org.page.waitForURL('**filter=niet_betaald**');
ok((await org.page.locator('[data-inschrijving]').count()) === 5, 'filter "Niet betaald": 5 spelers');
await org.page.click('nav[aria-label="Filter op status"] >> text=Wachtlijst');
await org.page.waitForURL('**filter=wachtlijst**');
ok((await org.page.locator('[data-inschrijving]').count()) === 3, 'filter "Wachtlijst": 3 spelers');
await org.page.goto(`${BASIS}/toernooien/${KERST}/inschrijvingen?zoek=anouk`);
ok((await org.page.locator('[data-inschrijving]').count()) === 1, 'zoeken op naam');
const anouk = org.page.locator('[data-inschrijving="Anouk de Wit"]');
const betaaldAl = await anouk.locator('text=Betaald').count();
if (!betaaldAl) { await anouk.locator('button:has-text("€ Tikkie")').click(); ok(await zie(anouk.locator('text=Betaald (tikkie)')), 'betaling via Tikkie afgevinkt'); }
await anouk.locator('summary:has-text("Meer")').click();
await anouk.locator('button:has-text("Afmelden")').click();
ok(await zie(org.page.locator('[data-inschrijving="Anouk de Wit"] >> text=Afgemeld')), 'speler afgemeld');
const doorMail = await mailAan('lotte.meijer@voorbeeld.nl', 'Er is plek');
ok(!!doorMail, 'eerste van de wachtlijst doorgeschoven en gemaild');
await org.page.goto(`${BASIS}/toernooien/${KERST}/inschrijvingen?filter=wachtlijst`);
t = await tekst(org.page);
ok((await org.page.locator('[data-inschrijving]').count()) === 2 && t.includes('Wachtlijst #1') && t.includes('Wachtlijst #2'), 'wachtlijst hernummerd');
await shot(org.page, '05-inschrijvingen');

console.log('Afmelden via de link in de mail');
{
  const mail = await mailAan('wim@voorbeeld.nl', 'Wachtlijst');
  const afmeld = mail.Text.match(/https?:\/\/\S+\/afmelden\/\S+/)[0];
  const { ctx, page } = await sessie(390, 844);
  await page.goto(afmeld);
  ok(await zie(page.locator('text=Wim Wachtlijst')), 'afmeldpagina toont naam');
  await page.click('button:has-text("Ja, afmelden")');
  ok(await zie(page.locator('text=Je bent afgemeld')), 'afgemeld via link');
  await ctx.close();
}

console.log('Speler toevoegen door organisator, met bevestigingsmail');
await org.page.goto(`${BASIS}/toernooien/${KERST}/inschrijvingen`);
await org.page.click('summary:has-text("+ Speler toevoegen")');
await org.page.fill('#naam', 'Vera Vooraf'); await org.page.fill('#email', 'vera@voorbeeld.nl');
await org.page.check('input[name=mailen]');
await org.page.click('button:has-text("Toevoegen")');
ok(await zie(org.page.locator('text=Speler toegevoegd. Bevestigingsmail verstuurd.')), 'toegevoegd en gemaild');
ok(!!(await mailAan('vera@voorbeeld.nl')), 'mail ontvangen');

console.log('Inchecken op twee tablets tegelijk (medewerker + organisator)');
const mw = await sessie(1180, 820);
await login(mw.page, 'medewerker@demo.nl');
await mw.page.goto(`${BASIS}/toernooien/${CLUB}/inchecken`);
await org.page.goto(`${BASIS}/toernooien/${CLUB}/inchecken`);
ok(await zie(mw.page.locator('[data-incheck-telling] >> text=12')), 'medewerker ziet 12 van 24 aanwezig');
ok((await mw.page.locator('[data-tegel]').count()) === 12, 'standaard alleen spelers die nog niet binnen zijn');
await shot(mw.page, '06-inchecken');
const naam = await mw.page.locator('[data-tegel]').first().getAttribute('data-tegel');
await mw.page.locator(`[data-tegel="${naam}"]`).click();
ok(await zie(mw.page.locator(`text=${naam} is ingecheckt`)), 'aantikken = ingecheckt, met melding');
ok(await zie(mw.page.locator('[data-incheck-telling] >> text=13')), 'teller direct bijgewerkt (13)');
ok(await zie(org.page.locator('[data-incheck-telling] >> text=13'), 5000), 'andere tablet ziet de wijziging via realtime');
await mw.page.click('button:has-text("Ongedaan maken")');
ok(await zie(mw.page.locator('[data-incheck-telling] >> text=12')), 'ongedaan maken werkt');
ok(await zie(org.page.locator('[data-incheck-telling] >> text=12'), 10000), 'ook realtime teruggezet op de andere tablet');
// betaald via de €-knop
await mw.page.click('button:has-text("Alle")');
await mw.page.fill('input[type=search]', 'sandra');
const euro = mw.page.locator('[data-tegel="Sandra Hoekstra"] + button');
const was = await euro.getAttribute('data-betaald');
await euro.click();
ok(await zie(mw.page.locator(`[data-tegel="Sandra Hoekstra"] + button[data-betaald="${was === 'ja' ? 'nee' : 'ja'}"]`)), '€-knop wisselt betaald');
await mw.page.fill('input[type=search]', '');
// ter plekke
await mw.page.click('button:has-text("+ Ter plekke toevoegen")');
await mw.page.fill('#tp-naam', 'Willem Walk-in');
await mw.page.click('button:has-text("Toevoegen en inchecken")');
ok(await zie(mw.page.locator('text=Willem Walk-in toegevoegd en ingecheckt')), 'ter plekke toegevoegd');
await mw.page.locator('button', { hasText: /^Binnen \(/ }).click();
ok(await zie(mw.page.locator('[data-tegel="Willem Walk-in"][aria-pressed="true"]')), 'staat direct als aanwezig');
ok(await zie(mw.page.locator('[data-tegel="Willem Walk-in"] + button[data-betaald="ja"]')), 'en direct als betaald');
await mw.page.goto(`${BASIS}/toernooien/${CLUB}/inschrijvingen`);
ok(!(await mw.page.locator('button:has-text("Verwijderen")').count()), 'medewerker ziet geen verwijderknop');
await mw.ctx.close();

console.log('CSV-export');
{
  const [download] = await Promise.all([org.page.waitForEvent('download'), org.page.goto(`${BASIS}/toernooien/${CLUB}/inschrijvingen`).then(() => org.page.click('text=Exporteren (CSV)'))]);
  const pad = await download.path();
  const inhoud = (await import('node:fs')).readFileSync(pad, 'utf8');
  ok(inhoud.startsWith('﻿Naam;Status;') && inhoud.includes('Willem Walk-in;Aanwezig'), 'CSV met puntkomma\'s en statussen');
}
await org.ctx.close();
await browser.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
