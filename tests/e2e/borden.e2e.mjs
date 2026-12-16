// v2 fase 3 in de browser: twee tablets koppelen (QR-link en code typen), wedstrijden verschijnen vanzelf (push),
// bord handmatig, ontkoppelen, en bij koppels de tellerkeuze op de tablet.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/borden.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koSetWinner, koResolve } from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
// een push (seintje) moet binnen enkele seconden aankomen; de tablet peilt zelf pas elke 20 s
const PUSH_MS = 6000;
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const org = await ctx.newPage();
const jsFout = (naam) => (e) => { fouten++; console.log(`  ✗ JS-fout (${naam}): ` + e.message); };
org.on('pageerror', jsFout('organisator'));
const shot = async (p, naam) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${naam}.png` }); };
const tabletCtx = () => b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL', hasTouch: true });

await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

/** Starten en knock-out maken (2 poules van 4, 2 door) zoals de wedstrijdtafel dat doet. */
async function knockout(T) {
  let s = (await sb.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
  const r = await sb.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
  if (r.error) throw new Error(r.error.message);
  s = (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
  const st = normaliseer(s.stand);
  poulesLoten(st, [4, 4], () => 0.42);
  st.phase = 'poolplay';
  for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
  st.settings.wCount = 2; st.settings.lCount = 0;
  koGenerate(st, () => 0.3);
  st.phase = 'knockout';
  await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'knock-out' });
  return st;
}

console.log('Toernooi met tablets aanmaken');
await org.goto(BASIS + '/toernooien/nieuw');
await org.fill('#naam', 'Tabletcup');
await org.fill('#datum', '2027-03-06');
await org.check('input[name="modus"][value="tablet"]');
await org.fill('#borden', '2');
await org.click('button:has-text("Toernooi aanmaken")');
await org.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
const T = org.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
ok(await zie(org.locator('[data-soort]', { hasText: 'Tablet per bord' })), 'toernooipagina: Enkel · Tablet per bord');
await sb.from('toernooien').update({ status: 'inschrijving' }).eq('id', T);
for (const n of ['Anton', 'Bram', 'Chris', 'Daan', 'Erik', 'Frank', 'Guus', 'Hugo']) {
  await sb.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Bord', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
ok(await zie(org.locator('nav a', { hasText: 'Borden' })), 'tabblad Borden zichtbaar');
await org.goto(BASIS + `/toernooien/${T}/borden`);
ok(await org.locator('[data-bordkaart]').count() === 2, 'twee borden');
ok(await org.locator('[data-bordkaart="1"][data-modus="tablet"]').count() === 1, 'bord 1 staat op tablet');

console.log('Tablet 1 koppelen via de QR-link');
await org.click('[data-koppel-bord="1"]');
ok(await zie(org.locator('[data-koppelvenster] svg')), 'koppelvenster met QR-code');
const code1 = (await org.locator('[data-koppelcode]').innerText()).trim();
ok(/^[0-9]{6}$/.test(code1), 'zes cijfers: ' + code1);
await shot(org, '02-koppelcode');
const c1 = await tabletCtx();
const t1 = await c1.newPage();
t1.on('pageerror', jsFout('tablet 1'));
await t1.goto(BASIS + '/bord?code=' + code1);   // zoals de camera de QR-code opent
ok(await zie(t1.locator('[data-bordnummer]', { hasText: 'Bord 1' })), 'tablet 1 hangt aan bord 1');
ok(await zie(t1.locator('[data-scherm="voor-start"]')), 'tablet 1: wachten op de start');
ok(new URL(t1.url()).search === '', 'code verdwijnt uit de adresbalk');
ok(await zie(org.locator('.melding-ok', { hasText: 'is gekoppeld aan bord 1' }), 10000), 'organisator: venster sluit vanzelf, "gekoppeld" ✓');
ok(await zie(org.locator('[data-bordkaart="1"] [data-online="ja"]'), 10000), 'bord 1: tablet online');
await shot(t1, '03-tablet-wacht');

console.log('Tablet 2 koppelen met de code');
await org.click('[data-koppel-bord="2"]');
const code2 = (await org.locator('[data-koppelcode]').innerText()).trim();
const c2 = await tabletCtx();
const t2 = await c2.newPage();
t2.on('pageerror', jsFout('tablet 2'));
await t2.goto(BASIS + '/bord');
ok(await zie(t2.locator('[data-koppelscherm]')), 'koppelscherm');
await t2.fill('#bord-code', '123');
ok(await t2.locator('button:has-text("Koppelen")').isDisabled(), 'koppelen kan pas met 6 cijfers');
await t2.fill('#bord-code', code2);
await t2.fill('#bord-naam', 'Tablet B');
await t2.click('button:has-text("Koppelen")');
ok(await zie(t2.locator('[data-bordnummer]', { hasText: 'Bord 2' })), 'tablet 2 hangt aan bord 2');
ok(await zie(org.locator('[data-bordkaart="2"] [data-apparaat="Tablet B"]'), 10000), 'organisator ziet "Tablet B" aan bord 2');

console.log('Toernooi start: wedstrijden verschijnen vanzelf');
const st = await knockout(T);
const naam = (id) => st.players.find((p) => p.id === id).name;
const m1 = st.ko.boards[0].matchId, m2 = st.ko.boards[1].matchId;
ok(await zie(t1.locator(`[data-scherm="wedstrijd"][data-sleutel="${m1}"]`), PUSH_MS), 'tablet 1 toont zijn wedstrijd binnen enkele seconden (push)');
ok(await zie(t2.locator(`[data-scherm="wedstrijd"][data-sleutel="${m2}"]`), PUSH_MS), 'tablet 2 toont zijn eigen wedstrijd');
ok(await zie(t1.locator('[data-nieuwe-wedstrijd]')), 'melding "Nieuwe wedstrijd op dit bord!"');
const d1 = st.ko.m[m1];
ok(await zie(t1.locator('[data-teller]', { hasText: naam(d1.teller) })), 'teller volgens de teller-regel: ' + naam(d1.teller));
ok(await zie(t1.locator('[data-format]', { hasText: '501 · double out · best of 3 legs' })), 'format: 501 · double out · best of 3 legs');
await shot(t1, '04-tablet-wedstrijd');

console.log('Uitslag aan de wedstrijdtafel: volgende wedstrijd');
let s = (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
const st2 = normaliseer(s.stand);
const [pa] = koResolve(st2).map[m1].players;
koSetWinner(st2, m1, pa);
await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st2, p_label: 'uitslag' });
const nieuw1 = st2.ko.boards[0].matchId;
ok(await zie(nieuw1 ? t1.locator(`[data-scherm="wedstrijd"][data-sleutel="${nieuw1}"]`) : t1.locator('[data-scherm="wachten"]'), PUSH_MS), 'tablet 1 gaat vanzelf door naar ' + (nieuw1 ?? 'het wachtscherm'));
await org.reload();
ok(await zie(org.locator('[data-bordkaart="1"] [data-nu]', { hasText: nieuw1 ? naam(koResolve(st2).map[nieuw1].players[0]) : 'Wacht' })), 'organisator ziet wat er op bord 1 staat');
await shot(org, '01-borden');

console.log('Bord 2 handmatig');
await org.click('[data-bordkaart="2"] [data-modus-knop="handmatig"]');
ok(await zie(t2.locator('[data-scherm="handmatig"]'), PUSH_MS), 'tablet 2 toont "handmatig afgehandeld"');
await shot(t2, '05-tablet-handmatig');
await org.click('[data-bordkaart="2"] [data-modus-knop="tablet"]');
ok(await zie(t2.locator('[data-scherm="wedstrijd"]'), PUSH_MS), 'terug naar tablet: wedstrijd weer op de tablet');

console.log('Ontkoppelen');
org.once('dialog', (d) => d.accept());
await org.click('[data-bordkaart="1"] [data-ontkoppel]');
ok(await zie(t1.locator('[data-koppelscherm]'), PUSH_MS), 'tablet 1 valt terug op het koppelscherm');
ok(await zie(t1.locator('[role="alert"]', { hasText: 'ontkoppeld' })), 'met de melding dat hij ontkoppeld is');
ok(await zie(org.locator('[data-bordkaart="1"] [data-koppel-bord="1"]'), 10000), 'bord 1 heeft weer "Tablet koppelen"');

console.log('Koppels: wie telt er');
let r = await sb.from('toernooien').insert({ eigenaar_id: (await sb.auth.getUser()).data.user.id, naam: 'Tablet koppels', datum: '2027-03-07', borden: 1, modus: 'tablet', type: 'koppels', status: 'inschrijving' }).select('id').single();
const K = r.data.id;
for (const [x, y, team] of [['Aart', 'Bert', 'De Pijlen'], ['Cees', 'Dolf', null], ['Ed', 'Fons', null], ['Gerrit', 'Henk', null], ['Ids', 'Jaap', 'Bullseyes'], ['Kees', 'Lars', null], ['Mart', 'Nico', null], ['Otto', 'Piet', null]]) {
  await sb.rpc('koppel_toevoegen', { p_toernooi: K, p_naam1: x, p_naam2: y, p_team: team, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const ck = (await sb.rpc('koppelcode_maken', { p_toernooi: K, p_bord: 1 })).data.code;
const c3 = await tabletCtx();
const t3 = await c3.newPage();
t3.on('pageerror', jsFout('tablet koppels'));
await t3.goto(BASIS + '/bord?code=' + ck);
ok(await zie(t3.locator('[data-bordnummer]', { hasText: 'Bord 1' })), 'koppeltablet gekoppeld');
const sk = await knockout(K);
const mk = sk.ko.m[sk.ko.boards[0].matchId];
const teller = sk.players.find((p) => p.id === mk.teller);
ok(await zie(t3.locator(`[data-tellerkeuze="${teller.name}"]`), PUSH_MS), 'tablet vraagt welke speler van ' + teller.name + ' telt');
ok(await t3.locator('[data-kies-teller]').count() === 2, 'twee knoppen: de spelers van het tellende koppel');
await shot(t3, '06-tablet-koppels-teller');
const tweede = t3.locator('[data-kies-teller]').nth(1);
const wie = await tweede.getAttribute('data-kies-teller');
await tweede.click();
ok(await zie(t3.locator('[data-teller-persoon]', { hasText: wie })), `gekozen: ${wie} telt`);
await t3.reload();
ok(await zie(t3.locator('[data-teller-persoon]', { hasText: wie })), 'keuze blijft na herladen');

console.log('Handmatige toernooien ongewijzigd');
await org.goto(BASIS + '/toernooien/10000000-0000-4000-a000-000000000004');
ok(await zie(org.locator('nav a', { hasText: 'Wedstrijdtafel' })) && await org.locator('nav a', { hasText: 'Borden' }).count() === 0, 'geen tabblad Borden bij een handmatig toernooi');

console.log('Opruimen');
for (const id of [T, K]) await sb.from('toernooien').delete().eq('id', id);
await b.close();
console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
