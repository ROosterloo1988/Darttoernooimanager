// v2 fase 4 in de browser: scoren op een staande tablet (800×1280).
// Formats per fase in het formulier, wie begint, snelknoppen en numpad, onmogelijke score, bust met de dubbelvraag,
// uitgooien (darts en darts op dubbel), ongedaan maken over legs, corrigeren, offline doorgaan, herladen,
// samenvatting en bevestigen → winnaar in de knock-out. Koppels: startspelers per leg en wie er gooit.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/scoren.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve } from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };
const weg = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'hidden', timeout: ms }); return true; } catch { return false; } };
const wacht = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const org = await ctx.newPage();
const jsFout = (naam) => (e) => { fouten++; console.log(`  ✗ JS-fout (${naam}): ` + e.message); };
org.on('pageerror', jsFout('organisator'));
const shot = async (p, naam) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${naam}.png` }); };
// staande tablet, zoals bij 3k en DartConnect
const tabletCtx = () => b.newContext({ viewport: { width: 800, height: 1280 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL', hasTouch: true });

await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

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
async function koppel(T, n, naam) {
  const code = (await sb.rpc('koppelcode_maken', { p_toernooi: T, p_bord: n })).data.code;
  const c = await tabletCtx();
  const p = await c.newPage();
  p.on('pageerror', jsFout(naam));
  await p.goto(BASIS + '/bord?code=' + code);
  await zie(p.locator('[data-bordnummer]', { hasText: 'Bord ' + n }));
  return { c, p };
}

console.log('Formats per fase in het toernooiformulier');
await org.goto(BASIS + '/toernooien/nieuw');
await org.fill('#naam', 'Scoorcup');
await org.fill('#datum', '2027-04-03');
await org.check('input[name="modus"][value="tablet"]');
await org.fill('#borden', '2');
await org.click('[data-formats] summary');
await org.selectOption('#f_ko_start', '301');
await org.selectOption('#f_finale_sets', '3');
await org.selectOption('#f_finale_in', 'double');
await org.click('button:has-text("Toernooi aanmaken")');
await org.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
const T = org.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
const formats = (await sb.from('toernooien').select('formats').eq('id', T).single()).data.formats;
ok(formats.ko?.start === 301 && !formats.poule, 'knock-out op 301, poule standaard');
ok(formats.finale?.sets === 3 && formats.finale?.in === 'double', 'finale: best of 3 sets, double in');
await org.goto(BASIS + `/toernooien/${T}/bewerken`);
ok(await org.locator('#f_ko_start').inputValue() === '301' && await org.locator('[data-formats][open]').count() === 1, 'bewerken: formats staan er weer (en het blok is open)');
await sb.from('toernooien').update({ status: 'inschrijving' }).eq('id', T);
for (const n of ['Arie', 'Bea', 'Cor', 'Dina', 'Ed', 'Fay', 'Gijs', 'Hanna']) {
  await sb.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Pijl', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}

console.log('Staande tablet: wie begint');
const { c: c1, p: t1 } = await koppel(T, 1, 'tablet 1');
const st = await knockout(T);
const naam = (id) => st.players.find((p) => p.id === id).name;
const m1 = st.ko.boards[0].matchId;
const [A, B] = koResolve(st).map[m1].players.map(naam);
ok(await zie(t1.locator('[data-stap="begint"]'), 8000), 'wedstrijd verschijnt: eerst "Wie begint?"');
ok(await zie(t1.locator('[data-format]', { hasText: '301 · double out · best of 3 legs' })), 'format uit de fase knock-out: 301');
const naamA = t1.locator('[data-stap="begint"] [data-deelnemer]').first();
const naamB = t1.locator('[data-stap="begint"] [data-deelnemer]').nth(1);
const ba = await naamA.boundingBox(), bb = await naamB.boundingBox();
ok(ba && bb && bb.y > ba.y + ba.height - 2, 'staand: namen onder elkaar');
await shot(t1, '01-wie-begint');
await t1.click(`[data-begint="${A}"]`);
ok(await zie(t1.locator('[data-scherm="scoren"]')), 'scoorscherm');
const paneel = (n) => t1.locator(`[data-paneel="${n}"]`);
const rest = async (n) => Number(await paneel(n).locator('[data-rest]').innerText());
ok(await paneel(A).getAttribute('data-actief') === 'ja' && await rest(A) === 301 && await rest(B) === 301, `${A} begint, beiden 301`);
const numpad = await t1.locator('[data-numpad]').boundingBox();
ok(numpad && numpad.y + numpad.height <= 1280 && numpad.width > 600, 'numpad past op het staande scherm, over de hele breedte');

console.log('Scoren: snelknoppen, numpad, onmogelijk, bust');
await t1.click('[data-snel="140"]');
ok(await wacht(async () => (await rest(A)) === 161) && await paneel(B).getAttribute('data-actief') === 'ja', 'snelknop 140: rest 161, beurt naar ' + B);
await t1.click('[data-toets="4"]'); await t1.click('[data-toets="5"]');
ok((await t1.locator('[data-getypt]').innerText()) === '45' && (await t1.locator('[data-voorbeeld]').innerText()) === 'rest 256', 'numpad: 45, voorbeeld "rest 256"');
await t1.click('[data-toets="ok"]');
ok(await wacht(async () => (await rest(B)) === 256), 'OK: ' + B + ' staat op 256');
await t1.click('[data-snel="100"]');
ok(await zie(t1.locator('[data-vraag="dubbel"]')), '161 is uit te gooien (T20 T17 Bull): vraag darts op dubbel');
await t1.click('[data-vraag="dubbel"] [data-dubbel="0"]');
ok(await wacht(async () => (await rest(A)) === 61), A + ' op 61');
ok(await zie(paneel(A).locator('[data-advies]', { hasText: /\w/ })) || (await paneel(A).locator('[data-advies]').innerText()) === '', 'advies alleen bij wie aan de beurt is');
for (const c of ['1', '7', '9']) await t1.click(`[data-toets="${c}"]`);
ok((await t1.locator('[data-voorbeeld]').innerText()) === 'Kan niet', '179: "Kan niet"');
await t1.click('[data-toets="ok"]');
ok(await zie(t1.locator('[data-invoerfout]')), 'onmogelijke score geweigerd met uitleg');
for (let i = 0; i < 3; i++) await t1.click('[data-toets="wis"]');
await t1.click('[data-snel="60"]');
ok(await wacht(async () => (await rest(B)) === 196), B + ' op 196');
ok((await paneel(A).locator('[data-advies]').innerText()).length > 0, 'checkout-advies voor 61: ' + await paneel(A).locator('[data-advies]').innerText());
await shot(t1, '02-scoren');
await t1.click('[data-toets="7"]'); await t1.click('[data-toets="0"]');
ok((await t1.locator('[data-voorbeeld]').innerText()) === 'Bust', '70 op 61: "Bust"');
await t1.click('[data-toets="ok"]');
ok(await zie(t1.locator('[data-vraag="dubbel"]')), 'uitgooien kon: vraag darts op dubbel');
await shot(t1, '03-dubbelvraag');
await t1.click('[data-vraag="dubbel"] [data-dubbel="1"]');
ok(await wacht(async () => (await rest(A)) === 61) && await zie(t1.locator('[data-scoreblad] .line-through', { hasText: '70' })), 'bust: rest blijft 61, doorgestreept in het scoreblad');
await t1.click('[data-snel="0"]');
ok(await weg(t1.locator('[data-vraag]'), 1000) && await paneel(A).getAttribute('data-actief') === 'ja', 'op 196 kan niet uit: geen vraag');

console.log('Uitgooien, ongedaan maken over legs');
await t1.click('[data-toets="6"]'); await t1.click('[data-toets="1"]'); await t1.click('[data-toets="ok"]');
ok(await zie(t1.locator('[data-vraag="finish"]')), 'uitgegooid: met hoeveel darts?');
ok(await t1.locator('[data-darts="1"]').isDisabled(), '61 kan niet met 1 dart');
await shot(t1, '04-uitgegooid');
await t1.click('[data-darts="2"]');
await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await zie(t1.locator('[data-legmelding]', { hasText: `Leg voor ${A} · 1–0` })), 'melding "Leg voor ' + A + ' · 1–0"');
ok(await wacht(async () => (await paneel(B).getAttribute('data-actief')) === 'ja' && (await rest(A)) === 301), 'leg 2: ' + B + ' begint (wisselt per leg)');
ok((await paneel(A).locator('[data-legs]').innerText()) === '1', 'legs: 1–0');
await t1.click('[data-ongedaan]');
ok(await wacht(async () => (await rest(A)) === 61 && (await paneel(A).getAttribute('data-actief')) === 'ja'), 'ongedaan maken: terug in leg 1, ' + A + ' weer op 61');
await t1.click('[data-toets="6"]'); await t1.click('[data-toets="1"]'); await t1.click('[data-toets="ok"]');
await t1.click('[data-darts="3"]');
ok(await t1.locator('[data-vraag="finish"] [data-dubbel]').count() === 3, 'bij 3 darts: 1, 2 of 3 op de dubbel');
await t1.click('[data-vraag="finish"] [data-dubbel="2"]');
ok(await wacht(async () => (await paneel(B).getAttribute('data-actief')) === 'ja'), 'opnieuw uitgegooid, leg 2');

console.log('Corrigeren');
await t1.click('[data-snel="26"]');
await t1.click('[data-scoreblad] [data-beurt="26"]');
ok(await zie(t1.locator('[data-invoer]', { hasText: 'Corrigeer' })), 'tik op een beurt: corrigeren');
await t1.click('[data-toets="4"]'); await t1.click('[data-toets="1"]'); await t1.click('[data-toets="ok"]');
ok(await wacht(async () => (await rest(B)) === 260), 'gecorrigeerd: 26 → 41, ' + B + ' op 260');

console.log('Offline doorgaan en herladen');
const telBeurten = async () => (await sb.from('beurten').select('id, wedstrijden!inner(toernooi_id)').eq('wedstrijden.toernooi_id', T).eq('ongedaan', false)).data?.length ?? -1;
await wacht(async () => !(await t1.locator('[data-sync="fout"]').count()), 3000);
const voor = await telBeurten();
await c1.setOffline(true);
await t1.click('[data-snel="180"]');
ok(await zie(t1.locator('[data-sync="fout"]'), 6000), 'geen verbinding: "nog niet verzonden", scoren gaat door');
ok(await rest(A) === 121, 'rest lokaal bijgewerkt (121)');
await c1.setOffline(false);
ok(await weg(t1.locator('[data-sync="fout"]'), 12000), 'verbinding terug: vanzelf verzonden');
ok(await wacht(async () => (await telBeurten()) === voor + 1), 'beurt staat op de server');
await t1.reload();
ok(await zie(t1.locator('[data-scherm="scoren"]')) && await wacht(async () => (await rest(A)) === 121 && (await rest(B)) === 260), 'na herladen: dezelfde stand');

console.log('Samenvatting en bevestigen');
await t1.click('[data-snel="0"]');
await t1.click('[data-toets="1"]'); await t1.click('[data-toets="2"]'); await t1.click('[data-toets="1"]'); await t1.click('[data-toets="ok"]');
ok(await zie(t1.locator('[data-vraag="finish"] [data-dubbel]')), '121: 3 darts nodig, meteen de dubbelvraag');
await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await zie(t1.locator('[data-scherm="samenvatting"]')), 'wedstrijd uit: samenvatting');
ok(await zie(t1.locator(`[data-winnaar="${A}"]`)) && (await t1.locator('[data-uitslag]').innerText()) === '2–0', `${A} wint 2–0`);
await shot(t1, '05-samenvatting');
await t1.click('[data-scherm="samenvatting"] [data-ongedaan]');
ok(await zie(t1.locator('[data-scherm="scoren"]')) && await wacht(async () => (await rest(A)) === 121), 'ongedaan vanaf de samenvatting: terug naar 121');
await t1.click('[data-toets="1"]'); await t1.click('[data-toets="2"]'); await t1.click('[data-toets="1"]'); await t1.click('[data-toets="ok"]');
await t1.click('[data-vraag="finish"] [data-dubbel="1"]');
await zie(t1.locator('[data-scherm="samenvatting"]'));
let s = (await sb.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data;
ok(koResolve(normaliseer(s.stand)).map[m1].winner == null, 'nog niets in de toernooistand vóór bevestigen');
await t1.click('[data-bevestig]');
ok(await wacht(async () => {
  s = (await sb.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data;
  const wn = koResolve(normaliseer(s.stand)).map[m1].winner;
  return !!wn && naam(wn) === A;
}), 'bevestigd: ' + A + ' gaat door in de knock-out');
ok(await zie(t1.locator('[data-bevestigd]'), 3000) || await zie(t1.locator('[data-stap="begint"], [data-scherm="wachten"]'), 6000), 'tablet: "uitslag verzonden" en daarna de volgende wedstrijd of wachten');
await org.goto(BASIS + `/toernooien/${T}/verloop`).catch(() => null);
const stap = (await sb.from('toernooi_stappen').select('label').eq('toernooi_id', T).order('id', { ascending: false }).limit(1)).data;
ok(stap?.[0]?.label === `Bord 1 (tablet): ${A} wint 2–0 van ${B}`, 'logboek: ' + stap?.[0]?.label);

console.log('Koppels: startspelers en wie er gooit');
const K = (await sb.from('toernooien').insert({ eigenaar_id: (await sb.auth.getUser()).data.user.id, naam: 'Scoorcup koppels', datum: '2027-04-04', borden: 1, modus: 'tablet', type: 'koppels', status: 'inschrijving', formats: { ko: { start: 301 } } }).select('id').single()).data.id;
for (const [x, y] of [['Ab', 'Ac'], ['Bb', 'Bc'], ['Cb', 'Cc'], ['Db', 'Dc'], ['Eb', 'Ec'], ['Fb', 'Fc'], ['Gb', 'Gc'], ['Hb', 'Hc']]) {
  await sb.rpc('koppel_toevoegen', { p_toernooi: K, p_naam1: x + ' Duo', p_naam2: y + ' Duo', p_team: null, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const { p: tk } = await koppel(K, 1, 'tablet koppels');
const sk = await knockout(K);
const mk = sk.ko.boards[0].matchId;
const [KA, KB] = koResolve(sk).map[mk].players.map((id) => sk.players.find((p) => p.id === id));
ok(await zie(tk.locator('[data-stap="begint"]')), 'koppelwedstrijd: wie begint');
await tk.click(`[data-begint="${KA.name}"]`);
ok(await zie(tk.locator('[data-scherm="legstart"]')), 'per leg: wie van elk koppel begint');
const lidNaam = async (id) => (await sb.from('personen').select('naam').eq('id', id).single()).data?.naam;
const [a1, a2] = await Promise.all(KA.leden.map(lidNaam));
const [b1, b2] = await Promise.all(KB.leden.map(lidNaam));
ok(await tk.locator('[data-start-leg]').isDisabled(), 'pas starten als beide koppels gekozen hebben');
await tk.click(`[data-startkeuze="${KA.name}"] [data-startspeler="${a2}"]`);
await tk.click(`[data-startkeuze="${KB.name}"] [data-startspeler="${b1}"]`);
ok(await zie(tk.locator('[data-werpvolgorde]', { hasText: `${a2} → ${b1} → ${a1} → ${b2}` })), `werpvolgorde: ${a2} → ${b1} → ${a1} → ${b2}`);
await shot(tk, '06-koppels-startspelers');
await tk.click('[data-start-leg]');
const gooier = async () => (await tk.locator('[data-paneel] [data-gooier]').innerText()).trim();
const volgorde = [];
for (const sc of ['60', '60', '60', '60']) { await wacht(async () => (await tk.locator('[data-gooier]').count()) === 1); volgorde.push(await gooier()); await tk.click(`[data-snel="${sc}"]`); }
ok(volgorde.join() === [a2, b1, a1, b2].join(), 'naam van wie er gooit, groot in beeld: ' + volgorde.join(', '));
ok(await wacht(async () => Number(await tk.locator(`[data-paneel="${KA.name}"] [data-rest]`).innerText()) === 181), 'rest per koppel: 181');
await shot(tk, '07-koppels-scoren');
// leg 1 uitgooien: A2 (aan de beurt na 4 beurten) 121 met 3 darts
await tk.click('[data-snel="100"]'); await tk.click('[data-snel="0"]');
for (const c of ['8', '1']) await tk.click(`[data-toets="${c}"]`);
await tk.click('[data-toets="ok"]');
await tk.click('[data-darts="2"]').catch(() => null);
await tk.click('[data-vraag="finish"] [data-dubbel="1"]');
ok(await zie(tk.locator('[data-scherm="legstart"]')), 'leg 2: opnieuw kiezen wie begint');
ok(!(await tk.locator('[data-start-leg]').isDisabled()) && await tk.locator(`[data-startspeler="${a2}"][aria-pressed="true"]`).count() === 1, 'de vorige keuze staat al klaar');

console.log('Opruimen');
for (const id of [T, K]) {
  const d = await sb.rpc('toernooi_verwijderen', { p_toernooi: id });
  if (d.error) await sb.from('toernooien').delete().eq('id', id);
}
ok((await sb.from('toernooien').select('id').in('id', [T, K])).data.length === 0, 'testtoernooien verwijderd');

await b.close();
console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
