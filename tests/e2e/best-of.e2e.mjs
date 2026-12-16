// v2: best of per knock-outronde in de browser.
// Toernooiformulier (opslaan en bewerken), de stand na het sluiten van de inschrijving, de keuze per ronde aan de
// wedstrijdtafel (tab Afdrukken) en het afdrukbare schema.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/best-of.e2e.mjs
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate } from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };
const wacht = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const stand = async (T) => (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, locale: 'nl-NL' });
const org = await ctx.newPage();
org.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

console.log('Toernooiformulier');
await org.goto(BASIS + '/toernooien/nieuw');
await org.fill('#naam', 'Best-of-cup');
await org.fill('#datum', '2027-05-01');
await org.fill('#borden', '2');
ok((await org.locator('[data-bo-rondes][open]').count()) === 0, 'blok "best of per knock-outronde" is standaard dicht');
await org.click('[data-bo-rondes] summary');
await org.selectOption('#bo_ronde_1', '7');
await org.selectOption('#bo_ronde_2', '5');
await org.click('button:has-text("Toernooi aanmaken")');
await org.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
const T = org.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
const sf = (await sb.from('toernooien').select('speelformat').eq('id', T).single()).data.speelformat;
ok(sf.ronden?.['1'] === 7 && sf.ronden?.['2'] === 5 && !('derde' in sf.ronden) && sf.ko_best_of === 3, 'opgeslagen: halve finale 7, kwartfinale 5, rest zoals knock-out');
ok(await zie(org.locator('text=halve finale best of 7')), 'samenvatting noemt de rondes');
await org.goto(BASIS + `/toernooien/${T}/bewerken`);
ok(await org.locator('#bo_ronde_1').inputValue() === '7' && await org.locator('#bo_ronde_3').inputValue() === '' && (await org.locator('[data-bo-rondes][open]').count()) === 1,
  'bewerken: keuzes staan er weer (en het blok is open)');

console.log('Inschrijving sluiten: de keuze gaat mee in de stand');
await sb.from('toernooien').update({ status: 'inschrijving' }).eq('id', T);
for (const n of ['Arie', 'Bea', 'Cor', 'Dina', 'Ed', 'Fay', 'Gijs', 'Hanna']) {
  await sb.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Pijl', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const r = await sb.rpc('toernooi_starten', { p_toernooi: T, p_versie: (await stand(T))?.versie ?? 0 });
ok(!r.error && r.data.ok, 'inschrijving gesloten');
let s = await stand(T);
ok(s.stand.settings.bestOfRonden?.['1'] === 7 && s.stand.settings.bestOfRonden?.['2'] === 5, 'stand: settings.bestOfRonden ' + JSON.stringify(s.stand.settings.bestOfRonden));
const st = normaliseer(s.stand);
poulesLoten(st, [4, 4], () => 0.42); st.phase = 'poolplay';
for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
st.settings.wCount = 2; st.settings.lCount = 0; st.settings.thirdW = true;
koGenerate(st, () => 0.3); st.phase = 'knockout';
const opg = await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'knock-out' });
ok(!opg.error && opg.data?.ok, 'knock-out gemaakt' + (opg.error ? ': ' + opg.error.message : ''));

console.log('Wedstrijdtafel: tab Afdrukken');
await org.goto(BASIS + `/toernooien/${T}/wedstrijdtafel`);
await org.locator('.tafel .subnav .tab', { hasText: 'Afdrukken' }).first().click();
ok(await zie(org.locator('[data-bo-rondes][open]')), 'blok staat open (er is een keuze per ronde)');
const rondes = await org.locator('[data-bo-rondes] select').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-bo-ronde')));
ok(JSON.stringify(rondes) === JSON.stringify(['1', 'derde']), 'schema van 4: halve finale en 3e/4e plaats (' + rondes.join(', ') + ')');
ok(await org.locator('[data-bo-ronde="1"]').inputValue() === '7', 'halve finale: best of 7');
await org.selectOption('[data-bo-ronde="derde"]', '1');
ok(await wacht(async () => (await stand(T)).stand.settings.bestOfRonden?.derde === 1), '3e/4e plaats best of 1 opgeslagen');
await org.selectOption('[data-bo-ronde="1"]', '0');
ok(await wacht(async () => { const x = (await stand(T)).stand.settings.bestOfRonden; return x && !('1' in x) && x['2'] === 5; }), 'halve finale weer "zoals knock-out" (sleutel weg)');
await org.selectOption('[data-bo-ronde="1"]', '9');
ok(await wacht(async () => (await stand(T)).stand.settings.bestOfRonden?.['1'] === 9), 'halve finale best of 9');
await org.click('button:has-text("Schema winnaarsronde")');
ok(await zie(org.locator('[data-voorbeeld="bracketW"] .pr-rh', { hasText: 'Halve finale · bo9' })), 'afdrukbaar schema: "Halve finale · bo9"');
ok(await zie(org.locator('[data-voorbeeld="bracketW"] .pr-rh', { hasText: 'Finale · bo5' })), 'finale volgt Finales: bo5');

console.log('Opruimen');
const d = await sb.rpc('toernooi_verwijderen', { p_toernooi: T });
if (d.error) await sb.from('toernooien').delete().eq('id', T);
await b.close();
console.log(`\n${checks - fouten}/${checks} controles geslaagd`);
process.exit(fouten ? 1 : 0);
