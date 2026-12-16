// v2 fase 2 in de browser: koppeltoernooi aanmaken, inschrijven als koppel (openbaar, door de organisatie en ter plekke),
// inchecken per speler, inschrijving sluiten, koppelnamen in poules/knock-out/briefjes en speler vervangen.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/koppels.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };
const wacht = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const org = await ctx.newPage();
org.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
const shot = async (p, naam) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${naam}.png`, fullPage: true }); };
await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

console.log('Toernooi aanmaken');
await org.goto(BASIS + '/toernooien/nieuw');
ok(await zie(org.locator('[data-soort-toernooi]', { hasText: 'Koppels (2 tegen 2)' })) && await zie(org.locator('[data-soort-toernooi]', { hasText: 'Tablet per bord' })), 'type en modus kiezen bij aanmaken');
await org.fill('#naam', 'Koppelcup');
await org.fill('#datum', '2027-02-14');
await org.check('input[name="type"][value="koppels"]');
await org.fill('#inschrijfgeld', '2,50');
await org.selectOption('#inschrijfgeld_per', 'persoon');
await shot(org, '01-nieuw-koppeltoernooi');
await org.click('button:has-text("Toernooi aanmaken")');
await org.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
const T = org.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
ok(await zie(org.locator('[data-soort]', { hasText: 'Koppels (2 tegen 2) · Handmatig' })), 'toernooipagina: Koppels · Handmatig');
ok(await zie(org.locator('dd', { hasText: '€ 2,50 per persoon (€ 5,00 per koppel)' })), 'inschrijfgeld per persoon (€ 5,00 per koppel)');
await sb.from('toernooien').update({ status: 'inschrijving' }).eq('id', T);
const slug = (await sb.from('toernooien').select('publieke_slug').eq('id', T).single()).data.publieke_slug;

console.log('Openbaar inschrijven als koppel');
const bez = await ctx.browser().newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const pub = await bez.newPage();
await pub.goto(`${BASIS}/inschrijven/${slug}`);
ok(await zie(pub.locator('h2', { hasText: 'Inschrijven als koppel' })) && await zie(pub.locator('[data-koppel-velden] #naam2')), 'formulier met twee spelers en teamnaam');
await pub.fill('#naam1', 'Anna Arends'); await pub.fill('#naam2', 'Bert Bos'); await pub.fill('#team', 'De Pijlen');
await pub.fill('#email', 'koppel@voorbeeld.nl'); await pub.check('input[name="akkoord"]');
await shot(pub, '02-inschrijven-als-koppel');
await pub.click('button:has-text("Inschrijven")');
ok(await zie(pub.locator('text=Je bent ingeschreven!')), 'koppel ingeschreven');
await bez.close();

console.log('Koppel toevoegen door de organisatie');
await org.goto(`${BASIS}/toernooien/${T}/inschrijvingen`);
await org.click('summary:has-text("+ Koppel toevoegen")');
await org.fill('#naam1', 'Cor Claassen'); await org.fill('#naam2', 'Dirk Dekker');
await org.click('button:has-text("Toevoegen")');
ok(await zie(org.locator('[data-inschrijving="Cor Claassen & Dirk Dekker"]')), 'zonder teamnaam: "Cor Claassen & Dirk Dekker"');
ok(await zie(org.locator('[data-inschrijving="De Pijlen"] [data-leden]', { hasText: 'Anna Arends & Bert Bos' })), 'met teamnaam: De Pijlen (Anna Arends & Bert Bos)');

console.log('Inchecken per speler');
await org.goto(`${BASIS}/toernooien/${T}/inchecken`);
const tegel = org.locator('[data-koppel-tegel="De Pijlen"]');
ok(await zie(tegel.locator('[data-tegel="Anna Arends"]')) && await zie(tegel.locator('[data-tegel="Bert Bos"]')), 'koppeltegel met per speler een knop');
await tegel.locator('[data-tegel="Anna Arends"]').click();
ok(await zie(org.locator('[role="status"]', { hasText: 'wacht op de partner' })), 'één speler binnen: wacht op de partner');
ok(await wacht(async () => (await org.locator('[data-incheck-telling]').innerText()).startsWith('0 van 2')), 'koppel telt nog niet als aanwezig');
await org.goto(`${BASIS}/toernooien/${T}/inchecken`);   // ook na herladen klopt het
await org.locator('[data-koppel-tegel="De Pijlen"] [data-tegel="Bert Bos"]').click();
ok(await zie(org.locator('[role="status"]', { hasText: 'De Pijlen is compleet' })), 'tweede speler binnen: koppel compleet');
ok(await wacht(async () => (await org.locator('[data-incheck-telling]').innerText()).startsWith('1 van 2')), 'koppel aanwezig');
await shot(org, '03-inchecken-per-speler');

console.log('Ter plekke');
for (const [a, c, team] of [['Els Elzinga', 'Fred Frans', ''], ['Gijs Groot', 'Hans Hoek', 'Bullseyes'], ['Ivo Iken', 'Jan Jansen', '']]) {
  await org.click('button:has-text("Ter plekke toevoegen")');
  await org.fill('#tp-naam1', a); await org.fill('#tp-naam2', c); if (team) await org.fill('#tp-team', team);
  await org.click('button:has-text("Toevoegen en inchecken")');
  await zie(org.locator('[role="status"]', { hasText: 'toegevoegd en ingecheckt' }));
}
ok(await wacht(async () => (await org.locator('[data-incheck-telling]').innerText()).startsWith('4 van 5')), 'ter plekke: 3 koppels direct aanwezig (4 van 5)');
const bet = (await sb.from('betalingen').select('bedrag_centen, inschrijvingen!inner(toernooi_id)').eq('inschrijvingen.toernooi_id', T)).data;
ok(bet.length === 3 && bet.every((x) => x.bedrag_centen === 500), 'betaald ter plekke: € 5,00 per koppel');
await org.locator('[data-koppel-tegel="Cor Claassen & Dirk Dekker"] [data-tegel="Cor Claassen"]').click();
await zie(org.locator('[role="status"]', { hasText: 'wacht op de partner' }));

console.log('Type ligt vast');
await org.goto(`${BASIS}/toernooien/${T}/bewerken`);
ok(await org.locator('input[name="type"][value="enkel"]').isDisabled(), 'type niet meer te wijzigen na inschrijvingen');

console.log('Wedstrijdtafel');
await org.goto(`${BASIS}/toernooien/${T}/wedstrijdtafel`);
ok(await wacht(async () => (await org.locator('[data-aanwezig]').getAttribute('data-aanwezig')) === '4'), '4 koppels aanwezig');
ok(await zie(org.locator('.tafel', { hasText: 'koppels aanwezig' })), 'tekst: koppels aanwezig');
await org.click('button:has-text("Inschrijving sluiten")');
ok(await zie(org.locator('.tafel .dlg', { hasText: '1 aangemelde koppel is nog niet compleet ingecheckt' })), 'waarschuwing: koppel niet compleet ingecheckt');
await org.locator('.tafel .dlg button', { hasText: 'Sluiten en poules maken' }).click();
await org.locator('.tafel .subnav .tab', { hasText: 'Poules' }).first().click();
await org.locator('[data-voorstel]').first().locator('button', { hasText: 'Kies dit voorstel' }).click();
ok(await zie(org.locator('[data-poule] .chip', { hasText: 'De Pijlen' })) && await zie(org.locator('[data-poule] .chip', { hasText: 'Ivo Iken & Jan Jansen' })), 'poules met koppelnamen');
await shot(org, '04-poules-koppels');

console.log('Speler vervangen tijdens het toernooi');
await org.goto(`${BASIS}/toernooien/${T}/inschrijvingen`);
const kaart = org.locator('[data-inschrijving="Ivo Iken & Jan Jansen"]');
await kaart.locator('summary:has-text("Meer")').click();
await kaart.locator('[data-speler-vervangen] select').selectOption({ label: 'Jan Jansen' });
await kaart.locator('[data-speler-vervangen] input[name="naam"]').fill('Karel Kok');
await kaart.locator('[data-speler-vervangen] button').click();
ok(await zie(org.locator('.melding-ok', { hasText: 'Speler vervangen door Karel Kok' })), 'Jan Jansen vervangen door Karel Kok');
ok(await zie(org.locator('[data-inschrijving="Ivo Iken & Karel Kok"] [data-leden]', { hasText: 'vervangen: Jan Jansen' })), 'vervangen speler blijft zichtbaar');
await shot(org, '05-speler-vervangen');
await org.goto(`${BASIS}/toernooien/${T}/wedstrijdtafel`);
await org.locator('.tafel .subnav .tab', { hasText: 'Poules' }).first().click();
ok(await zie(org.locator('[data-poule] .chip', { hasText: 'Ivo Iken & Karel Kok' })), 'wedstrijdtafel toont direct de nieuwe naam');

console.log('Publieksscherm');
const code = (await sb.from('toernooien').select('schermcode').eq('id', T).single()).data.schermcode;
const scherm = await b.newPage({ viewport: { width: 1600, height: 900 } });
await scherm.goto(`${BASIS}/scherm/${code}?pagina=poules`);
ok(await zie(scherm.locator('text=De Pijlen')) && await zie(scherm.locator('text=Ivo Iken & Karel Kok')), 'publieksscherm toont koppelnamen');
if (SHOTS) await scherm.screenshot({ path: `${SHOTS}/06-publieksscherm-koppels.png` });

await b.close();
await sb.from('toernooien').delete().eq('id', T);
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
