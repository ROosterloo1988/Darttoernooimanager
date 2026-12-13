// End-to-end test fase 1: klikt door de echte webapp (Chromium via Playwright).
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/fase1.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // vooraf geïnstalleerd, of: npm i -D playwright

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const MAILPIT = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }

const browser = await chromium.launch();
async function nieuweSessie() {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
  page.on('dialog', (d) => d.accept());
  return { ctx, page };
}
async function login(page, email, ww = 'darts123') {
  await page.goto(BASIS + '/inloggen');
  await page.fill('#email', email);
  await page.fill('#wachtwoord', ww);
  await page.click('button:has-text("Inloggen")');
  await page.waitForLoadState('networkidle');
}
async function zie(loc) { try { await loc.first().waitFor({ state: 'visible', timeout: 8000 }); return true; } catch { return false; } }
const tekstVan = async (page) => (await page.locator('main').innerText()).replace(/\u00a0/g, ' ');
const shot = async (page, naam) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png`, fullPage: true }); };

const uniek = Date.now().toString(36);
const nieuwEmail = `nieuw-${uniek}@demo.nl`;

console.log('Niet ingelogd');
{
  const { ctx, page } = await nieuweSessie();
  await page.goto(BASIS + '/dashboard');
  ok(page.url().includes('/inloggen?volgende=%2Fdashboard'), 'beveiligde pagina stuurt naar inloggen');
  await shot(page, '01-inloggen');
  await page.fill('#email', 'organisator@demo.nl'); await page.fill('#wachtwoord', 'fout-wachtwoord');
  await page.click('button:has-text("Inloggen")');
  ok(await zie(page.locator('text=Onjuist e-mailadres of wachtwoord')), 'foutmelding bij verkeerd wachtwoord (Nederlands)');
  await ctx.close();
}

console.log('Registreren en toernooi beheren');
let toernooiUrl;
{
  const { ctx, page } = await nieuweSessie();
  await page.goto(BASIS + '/registreren');
  await page.fill('#naam', 'Test Organisator');
  await page.fill('#organisatie_naam', 'DC Testpijl');
  await page.fill('#email', nieuwEmail);
  await page.fill('#wachtwoord', 'geheim123'); await page.fill('#wachtwoord2', 'geheim123');
  await page.click('button:has-text("Account aanmaken")');
  await page.waitForURL('**/dashboard');
  ok(await zie(page.locator('text=Welkom, Test Organisator')), 'na registreren op leeg dashboard');
  ok(await zie(page.locator('header >> text=DC Testpijl')), 'organisatienaam in de kop');

  await page.click('text=+ Nieuw toernooi');
  await page.fill('#naam', 'E2E Toernooi');
  await page.fill('#datum', '2027-03-14');
  await page.fill('#starttijd', '19:30');
  await page.fill('#locatie', 'Testzaal');
  await page.fill('#borden', '6');
  await page.fill('#max_deelnemers', '40');
  await page.fill('#inschrijfgeld', '7,50');
  await page.fill('#inschrijving_sluit_op', '2027-03-13T18:00');
  await page.selectOption('#verliezers', '-1');
  await page.check('input[name=derde_plaats_wr]');
  await shot(page, '03-nieuw-toernooi');
  await page.click('button:has-text("Toernooi aanmaken")');
  await page.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
  toernooiUrl = page.url().split('?')[0];
  const tekst = await tekstVan(page);
  ok(tekst.includes('Toernooi aangemaakt'), 'toernooi aangemaakt');
  ok(/zondag 14 maart 2027, aanvang 19:30 uur/i.test(tekst), 'datum en aanvang in het Nederlands');
  ok(tekst.includes('€ 7,50'), 'inschrijfgeld als € 7,50');
  ok(tekst.includes('13 mrt 2027, 18:00'), 'sluitingstijd in Nederlandse tijd bewaard');
  ok(tekst.includes('plaats 3 en lager → Verliezersronde'), 'doorgangsregel "alle overigen"');
  ok(tekst.includes('Wedstrijd om 3e/4e plaats: Winnaarsronde'), '3e/4e plaats WR');

  await page.click('button:has-text("Inschrijving openen")');
  ok(await zie(page.locator('main >> text=Inschrijving open')), 'status naar "Inschrijving open"');
  await page.click('button:has-text("Terug naar concept")');
  ok(await zie(page.locator('main >> text=Concept')), 'status terugzetten werkt');

  await page.click('text=Bewerken');
  await page.fill('#naam', 'E2E Toernooi (bewerkt)');
  await page.click('button:has-text("Wijzigingen opslaan")');
  ok(await zie(page.locator('h1:has-text("E2E Toernooi (bewerkt)")')), 'bewerken werkt');

  // uitnodiging voor de medewerker
  await page.fill('#email', 'medewerker@demo.nl');
  await page.click('button:has-text("Uitnodigen")');
  const link = (await page.locator('[data-uitnodiging]').innerText()).trim();
  ok(link.includes('/uitnodiging/'), 'uitnodigingslink zichtbaar');
  await shot(page, '04-toernooi');

  // kopiëren
  await page.click('text=Kopiëren als nieuw toernooi');
  ok(await page.inputValue('#naam') === 'E2E Toernooi (bewerkt)' && await page.inputValue('#borden') === '6' && await page.inputValue('#datum') === '', 'kopie neemt instellingen over, datum leeg');
  await page.fill('#naam', 'E2E Kopie'); await page.fill('#datum', '2027-04-11');
  await page.click('button:has-text("Toernooi aanmaken")');
  await page.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
  ok(await tekstVan(page).then((t) => t.includes('plaats 3 en lager → Verliezersronde')), 'kopie heeft dezelfde doorgangsregels');
  await page.click('button:has-text("Definitief verwijderen")');
  await page.waitForURL('**/dashboard?**');
  ok(await zie(page.locator('text=Toernooi verwijderd')), 'kopie verwijderd');
  ok(await zie(page.locator('text=E2E Toernooi (bewerkt)')) && !(await page.locator('text=E2E Kopie').count()), 'dashboard toont alleen het overgebleven toernooi');
  await ctx.close();

  console.log('Medewerker accepteert uitnodiging');
  const s2 = await nieuweSessie();
  await s2.page.goto(link);
  ok(await zie(s2.page.locator('text=nodigt je uit')), 'uitnodiging zonder login te zien');
  await s2.page.click('text=Inloggen om te accepteren');
  await s2.page.fill('#email', 'medewerker@demo.nl'); await s2.page.fill('#wachtwoord', 'darts123');
  await s2.page.click('button:has-text("Inloggen")');
  await s2.page.waitForURL('**/uitnodiging/**');
  await s2.page.click('button:has-text("Uitnodiging accepteren")');
  await s2.page.waitForURL(/\/toernooien\//);
  ok(await zie(s2.page.locator('text=Je bent nu medewerker')), 'uitnodiging geaccepteerd');
  ok(!(await s2.page.locator('text=Bewerken').count()) && !(await s2.page.locator('text=Definitief verwijderen').count()), 'medewerker ziet geen bewerk- of verwijderknoppen');
  await s2.page.goto(toernooiUrl + '/bewerken');
  ok(!s2.page.url().endsWith('/bewerken'), 'medewerker kan bewerkpagina niet openen');
  await s2.page.goto(BASIS + '/dashboard');
  ok(await zie(s2.page.locator('text=Medewerker')) && await zie(s2.page.locator('text=Clubkampioenschap')), 'dashboard medewerker toont beide toernooien met label');
  await s2.ctx.close();
}

console.log('Dashboard en historie organisator');
{
  const { ctx, page } = await nieuweSessie();
  await login(page, 'organisator@demo.nl');
  const t = await tekstVan(page);
  ok(/Lopend \(1\)[\s\S]*Clubkampioenschap[\s\S]*Komend \(1\)[\s\S]*Kersttoernooi[\s\S]*Afgelopen \(2\)/.test(t), 'dashboard: lopend, komend en afgelopen');
  ok(!t.includes('Bullseye Open') && !t.includes('E2E Toernooi'), 'geen toernooien van anderen');
  await shot(page, '02-dashboard');
  await page.click('nav >> text=Historie');
  await page.waitForURL('**/historie');
  ok(await zie(page.locator('text=Voorjaarstoernooi')) && await zie(page.locator('text=Zomeravondtoernooi')), 'historie toont afgelopen toernooien');
  await page.click('text=Voorjaarstoernooi');
  await page.waitForURL(/\/historie\/[0-9a-f-]{36}/);
  const h = await tekstVan(page);
  ok(h.includes('Winnaar: Kees Jansen') && h.includes('Winnaar: Ronald Bos'), 'winnaars WR en VR');
  ok(h.includes('Poule A') && h.includes('Poule B'), 'poules met eindstand');
  await shot(page, '05-historie');
  await page.click('nav >> text=Spelers');
  await page.waitForURL('**/spelers');
  const s = await tekstVan(page);
  ok(/Kees Jansen\s+2\s+1/.test(s), 'spelersoverzicht: Kees 2 toernooien, 1x winnaar WR');
  await page.fill('input[name=zoek]', 'mark'); await page.click('button:has-text("Zoeken")');
  ok((await page.locator('tbody tr').count()) === 1, 'zoeken op naam');
  await page.click('text=Mark Smit');
  ok(await zie(page.locator('text=Winnaar WR')), 'resultaten per speler over meerdere toernooien');
  await shot(page, '06-speler');
  await page.click('button:has-text("Speler verwijderen")');
  ok(await zie(page.locator('text=De gegevens van de speler zijn verwijderd')) && !(await page.locator('text=Mark Smit').count()), 'speler verwijderen (AVG)');
  await ctx.close();
}

console.log('Beheerder blokkeert account');
{
  const { ctx, page } = await nieuweSessie();
  await login(page, 'beheerder@demo.nl');
  await page.goto(BASIS + '/beheer');
  ok(await zie(page.locator(`text=${nieuwEmail}`)), 'beheerder ziet nieuw account');
  await shot(page, '07-beheer');
  const kaart = page.locator('.kaart', { hasText: nieuwEmail });
  await kaart.locator('button:has-text("Blokkeren")').click();
  ok(await zie(page.locator(`text=${nieuwEmail} is geblokkeerd`)), 'account geblokkeerd');
  await ctx.close();
  const s2 = await nieuweSessie();
  await login(s2.page, nieuwEmail, 'geheim123');
  ok(await zie(s2.page.locator('text=geblokkeerd')), 'geblokkeerd account kan niet inloggen');
  await s2.ctx.close();
  const s3 = await nieuweSessie();
  await login(s3.page, 'organisator@demo.nl');
  await s3.page.goto(BASIS + '/beheer');
  ok(s3.page.url().endsWith('/dashboard'), 'organisator kan beheerpagina niet openen');
  await s3.ctx.close();
}

console.log('Wachtwoord vergeten');
{
  await fetch(MAILPIT + '/api/v1/messages', { method: 'DELETE' });
  const { ctx, page } = await nieuweSessie();
  await page.goto(BASIS + '/wachtwoord-vergeten');
  await page.fill('#email', 'bullseye@demo.nl');
  await page.click('button:has-text("Stuur link")');
  ok(await zie(page.locator('text=Als er een account bij dit adres hoort')), 'neutrale bevestiging');
  let bericht;
  for (let i = 0; i < 20 && !bericht; i++) {
    const r = await (await fetch(MAILPIT + '/api/v1/messages')).json();
    bericht = r.messages?.find((m) => m.To?.some((t) => t.Address === 'bullseye@demo.nl'));
    if (!bericht) await new Promise((res) => setTimeout(res, 500));
  }
  ok(!!bericht, 'herstelmail ontvangen');
  const inhoud = await (await fetch(MAILPIT + '/api/v1/message/' + bericht.ID)).json();
  const herstel = (inhoud.Text.match(/https?:\/\/\S+/) || [])[0];
  await page.goto(herstel);
  await page.waitForURL('**/wachtwoord-herstellen**');
  await page.fill('#wachtwoord', 'nieuw-wachtwoord1'); await page.fill('#wachtwoord2', 'nieuw-wachtwoord1');
  await page.click('button:has-text("Wachtwoord opslaan")');
  await page.waitForURL('**/dashboard**');
  ok(await zie(page.locator('text=Je wachtwoord is gewijzigd')), 'nieuw wachtwoord ingesteld');
  await ctx.close();
  const s2 = await nieuweSessie();
  await login(s2.page, 'bullseye@demo.nl', 'nieuw-wachtwoord1');
  ok(s2.page.url().endsWith('/dashboard'), 'inloggen met nieuw wachtwoord');
  await s2.page.setViewportSize({ width: 390, height: 844 });
  await shot(s2.page, '08-telefoon-dashboard');
  await s2.ctx.close();
}

await browser.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
