// v2: doorgang per poulegrootte en de winnaarsronde aanvullen, in de browser.
// Toernooiformulier (opslaan en bewerken), de stand na het sluiten van de inschrijving, en aan de wedstrijdtafel:
// zonder uitslagen (eindstand aangetikt) kiest de tafel wie de winnaarsronde aanvult.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/doorgang.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koResolve } from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };
const wacht = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const stand = async (T) => (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'nl-NL' });
const org = await ctx.newPage();
org.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

console.log('Toernooiformulier');
await org.goto(BASIS + '/toernooien/nieuw');
await org.fill('#naam', 'Doorgang-cup');
await org.fill('#datum', '2027-06-01');
await org.fill('#borden', '4');
ok((await org.locator('[data-doorgang-meer][open]').count()) === 0, 'blok "per poulegrootte en aanvullen" is standaard dicht');
await org.click('[data-doorgang-meer] summary');
await org.selectOption('#door_5', '3');
await org.check('input[name=aanvullen]');
await org.click('button:has-text("Toernooi aanmaken")');
await org.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
const T = org.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
const dg = (await sb.from('toernooien').select('doorgang').eq('id', T).single()).data.doorgang;
ok(dg.per_grootte?.['5'] === 3 && !('4' in dg.per_grootte) && dg.aanvullen === true && dg.winnaars === 2, 'opgeslagen: poule van 5 plaats 1 t/m 3, aanvullen aan ' + JSON.stringify(dg));
ok(await zie(org.locator('text=poule van 5: plaats 1 t/m 3')), 'samenvatting noemt de regels');
await org.goto(BASIS + `/toernooien/${T}/bewerken`);
ok(await org.locator('#door_5').inputValue() === '3' && await org.locator('#door_4').inputValue() === '' && await org.locator('input[name=aanvullen]').isChecked() && (await org.locator('[data-doorgang-meer][open]').count()) === 1,
  'bewerken: keuzes staan er weer (en het blok is open)');

console.log('Inschrijving sluiten: de regels gaan mee in de stand');
await sb.from('toernooien').update({ status: 'inschrijving' }).eq('id', T);
for (let i = 1; i <= 24; i++) {
  await sb.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: 'Speler ' + String(i).padStart(2, '0'), p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const r = await sb.rpc('toernooi_starten', { p_toernooi: T, p_versie: (await stand(T))?.versie ?? 0 });
ok(!r.error && r.data.ok, 'inschrijving gesloten');
let s = await stand(T);
ok(s.stand.settings.doorPerGrootte?.['5'] === 3 && s.stand.settings.aanvullen === true, 'stand: doorPerGrootte en aanvullen ' + JSON.stringify(s.stand.settings.doorPerGrootte));

// 6 poules van 4, eindstand aangetikt (geen uitslagen): 12 door, aanvullen tot 16 = 4 van de 6 nummers 3
const st = normaliseer(s.stand);
poulesLoten(st, [4, 4, 4, 4, 4, 4], () => 0.42); st.phase = 'poolplay';
for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
const opg = await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'poules aangetikt' });
ok(!opg.error && opg.data?.ok, 'poules gespeeld (aangetikt)');

console.log('Wedstrijdtafel: tab Knock-out');
await org.goto(BASIS + `/toernooien/${T}/wedstrijdtafel`);
await org.locator('.tafel .subnav .tab', { hasText: 'Knock-out' }).first().click();
ok(await zie(org.locator('[data-per-grootte="4"]')) && (await org.locator('[data-per-grootte]').count()) === 1, 'per poulegrootte: alleen de grootte die er is (4)');
ok(await org.locator('[data-aanvullen="aan"]').count() === 1, 'aanvullen staat aan');
ok(await zie(org.locator('[data-aanvul-info]', { hasText: '4 beste volgende nummers' })), 'uitleg: aangevuld met 4');
ok(await zie(org.locator('[data-aanvul-keuze]', { hasText: 'Kies 4 van deze 6' })), 'tafel moet kiezen: 4 van de 6 nummers 3');
const knop = org.locator('button:has-text("Knock-out schema maken")');
ok(await knop.isDisabled(), 'schema maken kan nog niet');
if (SHOTS) await org.screenshot({ path: `${SHOTS}/01-aanvullen-kiezen.png`, fullPage: true });
const kandidaten = await org.locator('[data-kandidaat]').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-kandidaat')));
const gekozen = kandidaten.slice(1, 5);
for (const id of gekozen) { await org.click(`[data-kandidaat="${id}"]`, { timeout: 5000 }).catch(async (e) => { if (SHOTS) await org.screenshot({ path: `${SHOTS}/fout.png`, fullPage: true }); throw e; }); }
await org.click(`[data-kandidaat="${kandidaten[5]}"]`);
ok(await wacht(async () => (await stand(T)).stand.settings.aanvulKeuze?.length === 4), 'vier gekozen; een vijfde kan niet');
ok(await wacht(async () => !(await knop.isDisabled())), 'nu kan het schema gemaakt worden');
await knop.click();
ok(await wacht(async () => (await stand(T)).stand.phase === 'knockout'), 'knock-out gemaakt');
s = await stand(T);
const ko = normaliseer(s.stand);
const inW = new Set(ko.ko.brackets.W.slots.filter(Boolean));
ok(ko.ko.brackets.W.size === 16 && inW.size === 16 && koResolve(ko).list.filter((d) => d.br === 'W' && d.bye).length === 0, 'winnaarsronde van 16, zonder vrijlotingen');
ok(gekozen.every((id) => inW.has(id)) && !inW.has(kandidaten[0]) && !inW.has(kandidaten[5]), 'precies de gekozen nummers 3 zitten erin');
const L = new Set((ko.ko.brackets.L?.slots ?? []).filter(Boolean));
ok(L.has(kandidaten[0]) && L.has(kandidaten[5]) && gekozen.every((id) => !L.has(id)), 'de andere twee nummers 3 naar de verliezersronde, de aangevulden niet');

console.log('Opruimen');
await sb.from('toernooien').delete().eq('id', T);
await b.close();
console.log(`\n${checks - fouten}/${checks} controles geslaagd`);
process.exit(fouten ? 1 : 0);
