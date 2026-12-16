// v2 fase 5 in de browser: een poule scoren op een staande tablet en de eindstand aan de wedstrijdtafel.
// Poulewedstrijd 1 op de tablet uitspelen en bevestigen → wedstrijd 2 verschijnt vanzelf; de rest via de API;
// daarna het schema met uitslagen op de tablet en aan de tafel de berekende stand (automatisch), tiebreakers,
// handmatig aantikken en "Automatische stand gebruiken".
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/poules.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten } from '../../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt } from '../../packages/dartlogica/src/x01.ts';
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
const userId = (await sb.auth.getUser()).data.user.id;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const org = await ctx.newPage();
const jsFout = (naam) => (e) => { fouten++; console.log(`  ✗ JS-fout (${naam}): ` + e.message); };
org.on('pageerror', jsFout('organisator'));
const shot = async (p, naam) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${naam}.png` }); };

await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

async function api(pad, token, body = {}) {
  const r = await fetch(BASIS + '/api/bord' + pad, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) };
}

console.log('Toernooi in de poulefase');
const T = (await sb.from('toernooien').insert({ eigenaar_id: userId, naam: 'Poulecup', datum: '2027-05-08', borden: 2, modus: 'tablet', status: 'inschrijving', formats: { poule: { start: 301 } } }).select('id').single()).data.id;
for (const n of ['Anouk', 'Bart', 'Cees', 'Dewi', 'Ellen', 'Floor', 'Gerrit', 'Hans']) {
  await sb.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Poel', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const code = (await sb.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 1 })).data.code;
const c1 = await b.newContext({ viewport: { width: 800, height: 1280 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL', hasTouch: true });
const t1 = await c1.newPage();
t1.on('pageerror', jsFout('tablet'));
await t1.goto(BASIS + '/bord?code=' + code);
await zie(t1.locator('[data-bordnummer]', { hasText: 'Bord 1' }));
const token = await t1.evaluate(() => localStorage.getItem('dt-bord-token'));
let s = (await sb.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
await sb.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
s = (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
const st = normaliseer(s.stand);
poulesLoten(st, [4, 4], () => 0.42);
st.phase = 'poolplay';
await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'poules' });
const pi = st.pools.findIndex((p) => p.board === 1), poule = st.pools[pi];
const naam = (id) => st.players.find((p) => p.id === id).name;
// winnaar is steeds wie eerder in de poule staat: een duidelijke eindstand (3, 2, 1, 0 punten)
const sterker = (x, y) => (poule.players.indexOf(x) < poule.players.indexOf(y) ? x : y);

console.log('Poulewedstrijd 1 op de staande tablet');
ok(await zie(t1.locator('[data-stap="begint"]'), 8000), 'wedstrijd verschijnt vanzelf: wie begint?');
ok(await zie(t1.locator('[data-ronde]', { hasText: `Poule ${poule.name} · wedstrijd 1 van 6` })), `"Poule ${poule.name} · wedstrijd 1 van 6"`);
ok(await zie(t1.locator('[data-format]', { hasText: '301 · double out · best of 3 legs' })), 'format van de poulefase: 301');
const namen = await t1.locator('[data-stap="begint"] [data-deelnemer]').allInnerTexts();
const ids = namen.map((n) => st.players.find((p) => p.name === n.split('\n')[0]).id);
const W = naam(sterker(ids[0], ids[1])), V = naam(ids[0] === sterker(ids[0], ids[1]) ? ids[1] : ids[0]);
await shot(t1, '01-poule-wie-begint');
await t1.click(`[data-begint="${W}"]`);
const rest = async (n) => Number(await t1.locator(`[data-paneel="${n}"] [data-rest]`).innerText());
const typ = async (getal) => { for (const c of String(getal)) await t1.click(`[data-toets="${c}"]`); await t1.click('[data-toets="ok"]'); };
// leg 1: W begint
await t1.click('[data-snel="180"]'); await t1.click('[data-snel="0"]');
await typ(121); await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await wacht(async () => (await t1.locator(`[data-paneel="${V}"]`).getAttribute('data-actief')) === 'ja' && (await rest(W)) === 301), 'leg 1 voor ' + W + ', leg 2 begint ' + V);
await shot(t1, '02-poule-scoren');
await t1.click('[data-snel="0"]'); await t1.click('[data-snel="180"]'); await t1.click('[data-snel="0"]');
await typ(121); await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await zie(t1.locator(`[data-scherm="samenvatting"] [data-winnaar="${W}"]`)), W + ' wint 2–0: samenvatting');
await t1.click('[data-bevestig]');
ok(await zie(t1.locator('[data-ronde]', { hasText: `Poule ${poule.name} · wedstrijd 2 van 6` }), 8000), 'bevestigd: wedstrijd 2 verschijnt vanzelf');
ok(await zie(t1.locator('[data-nieuwe-wedstrijd]')), 'melding "Nieuwe wedstrijd op dit bord!"');

console.log('Rest van de poule (via de API, zoals een tweede tablet)');
for (let i = 2; i <= 6; i++) {
  const d = (await api('', token, { status: {} })).data;
  const w = d.weergave.huidig, rij = d.wedstrijd;
  const win = sterker(w.a.id, w.b.id);
  const lijst = [];
  const inv = () => ({ format: w.format, a: { id: w.a.id, leden: [w.a.id] }, b: { id: w.b.id, leden: [w.b.id] }, begint: win, legStarts: [], beurten: lijst });
  for (let k = 0; k < 20; k++) {
    const t = x01Toestand(inv());
    if (t.klaar) break;
    const r = t.aan.rest[t.aan.deelnemer];
    lijst.push({ id: randomUUID(), ...(t.aan.deelnemer !== win ? nieuweBeurt(t, 0, t.aan.uitMogelijk ? { dubbel: 0 } : {}) : r === 301 ? nieuweBeurt(t, 180) : nieuweBeurt(t, r, { darts: 3, dubbel: 1 })) });
  }
  await api('/beurten', token, { wedstrijd: rij.id, versie: rij.versie, begint: win, legStarts: [], beurten: lijst });
  const bv = await api('/bevestigen', token, { wedstrijd: rij.id });
  if (bv.status !== 200) { ok(false, `wedstrijd ${i}: ${JSON.stringify(bv.data)}`); break; }
}
ok(await zie(t1.locator('[data-scherm="poules"]', { hasText: 'Alle poulewedstrijden op dit bord zijn gespeeld' }), 25000), 'tablet: alle poulewedstrijden gespeeld, schema met uitslagen');
ok(await t1.locator('[data-scherm="poules"] [data-uitslag]').count() === 6, '6 uitslagen in het schema');
ok(await t1.locator(`[data-tablet-stand="${poule.name}"] tbody tr`).count() === 4, 'en de poulestand op de tablet');
await shot(t1, '03-poule-klaar');

console.log('Wedstrijdtafel: berekende eindstand');
await org.goto(BASIS + `/toernooien/${T}/wedstrijdtafel`);
await org.locator('.tafel .subnav .tab', { hasText: 'Eindstanden' }).first().click();
const kaart = org.locator(`[data-eindstand="${poule.name}"]`);
ok(await zie(kaart.locator(`[data-poulestand="${poule.name}"] table`)), 'tabel met de poulestand');
ok(await zie(kaart.locator('[data-bron="auto"]')) && await zie(kaart.locator('.pill.ok', { hasText: 'Afgerond' })), 'poule afgerond, eindstand "automatisch"');
const verwacht = [...poule.players].map(naam);
const regels = await kaart.locator('.pstand tbody tr td:nth-child(2)').allInnerTexts();
ok(JSON.stringify(regels) === JSON.stringify(verwacht), 'volgorde: ' + regels.join(', '));
ok(await zie(org.locator('[data-tiebreakers] select')), 'instelling "bij gelijke punten" zichtbaar');
if (SHOTS) await kaart.screenshot({ path: `${SHOTS}/04-tafel-eindstand.png` });
await kaart.locator('.rk.placed').last().click();
ok(await zie(kaart.locator('[data-auto-stand]')), 'handmatig aangepast: knop "Automatische stand gebruiken"');
ok(await kaart.locator('.rk.placed').count() === 3, 'eindstand handmatig aangepast (3 plekken)');
await kaart.locator('[data-auto-stand]').click();
ok(await wacht(async () => (await kaart.locator('.rk.placed').count()) === 4) && await zie(kaart.locator('[data-bron="auto"]')), 'terug naar de automatische eindstand');
const nu = (await sb.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data.stand;
ok(nu.pools[pi].rankingBron === 'auto' && nu.pools[pi].ranking.length === 4, 'opgeslagen in de stand');
await org.locator('[data-tiebreaker="1"]').selectOption('gemiddelde');
ok(await wacht(async () => (await sb.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data.stand.settings.tiebreakers?.[0] === 'gemiddelde'), 'tiebreaker gewijzigd en opgeslagen');

console.log('Opruimen');
const d = await sb.rpc('toernooi_verwijderen', { p_toernooi: T });
if (d.error) await sb.from('toernooien').delete().eq('id', T);
ok((await sb.from('toernooien').select('id').eq('id', T)).data.length === 0, 'testtoernooi verwijderd');
await b.close();
console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
