// v2 fase 8 in de browser: live meekijken op /live/<code> (telefoon) en "Live borden" op het publieksscherm.
// Tablets scoren via de API; de telefoon en het scherm volgen via broadcast zonder opnieuw op te halen.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/live.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate } from '../../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt } from '../../packages/dartlogica/src/x01.ts';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const SHOTS = process.argv[2] || null;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };
async function api(pad, token, body = {}) {
  const r = await fetch(BASIS + '/api/bord' + pad, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const bord = (token) => api('', token, { status: { online: true } });
const org = createClient(URL, KEY, opts);
const beheer = createClient(URL, SERVICE, opts);
await org.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const { data: { user } } = await org.auth.getUser();

async function startenMetKnockout(T) {
  let s = (await org.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
  const r = await org.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
  if (r.error) throw new Error(r.error.message);
  s = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
  const st = normaliseer(s.stand);
  poulesLoten(st, [4, 4], () => 0.42);
  st.phase = 'poolplay';
  for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
  st.settings.wCount = 2; st.settings.lCount = 0;
  koGenerate(st, () => 0.3);
  st.phase = 'knockout';
  const o = await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'test' });
  if (o.error || !o.data.ok) throw new Error('opslaan mislukt');
}
const koppelTablet = async (T, n) => (await api('/koppelen', null, { code: (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: n })).data.code })).data.token;

/** Een tablet zoals in de browser: houdt de lijst bij en stuurt die na elke wijziging helemaal op. */
function tablet(token, rij, w) {
  const s = { versie: rij.versie, begint: rij.begint, legStarts: rij.legs ?? [], beurten: rij.beurten ?? [] };
  const partij = (d) => ({ id: d.id, leden: d.leden.length ? d.leden : [d.id] });
  const inv = () => ({ format: w.format, a: partij(w.a), b: partij(w.b), begint: s.begint, legStarts: s.legStarts, beurten: s.beurten });
  return {
    s,
    toestand: () => x01Toestand(inv()),
    inv,
    async stuur() {
      const r = await api('/beurten', token, { wedstrijd: rij.id, versie: s.versie, begint: s.begint, legStarts: s.legStarts, beurten: s.beurten });
      if (r.status === 200 && r.data.wedstrijd) s.versie = r.data.wedstrijd.versie;
      return r;
    },
    gooi(score, extra = {}) {
      const nb = nieuweBeurt(x01Toestand(inv()), score, extra);
      if (!nb) throw new Error('niemand aan de beurt');
      s.beurten = [...s.beurten, { id: randomUUID(), ...nb }];
    },
    /** Leg winnen in 301 met 180 + 121 (de tegenstander gooit 0). */
    legVoor(winnaar) {
      for (let i = 0; i < 6; i++) {
        const t = x01Toestand(inv());
        if (!t.aan) break;
        if (t.aan.deelnemer !== winnaar) { this.gooi(0, t.aan.uitMogelijk ? { dubbel: 0 } : {}); continue; }
        const rest = t.aan.rest[winnaar];
        if (rest === 301) this.gooi(180);
        else { this.gooi(rest, { darts: 3, dubbel: 1 }); return; }
      }
    },
  };
}

console.log('Voorbereiding: knock-out met twee tabletborden');
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Kampioenschap Live', datum: '2027-10-02', locatie: 'De Roos', borden: 2, modus: 'tablet', status: 'inschrijving',
  formats: { ko: { start: 501, legs: 3 } },
}).select('id, schermcode').single();
const T = r.data.id, SCHERM = r.data.schermcode;
for (const n of ['Anna de Vries', 'Bram Jansen', 'Carla Smit', 'Dirk Bakker', 'Eva Visser', 'Frank de Boer', 'Gerda Mulder', 'Henk Bos']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tok1 = await koppelTablet(T, 1), tok2 = await koppelTablet(T, 2);
await startenMetKnockout(T);
const tabs = [];
for (const tok of [tok1, tok2]) {
  const a = await bord(tok);
  const t = tablet(tok, a.data.wedstrijd, a.data.weergave.wedstrijd);
  t.w = a.data.weergave.wedstrijd; t.id = a.data.wedstrijd.id; t.tok = tok;
  t.s.begint = t.w.a.id; await t.stuur();
  tabs.push(t);
}
// bord 1 al een eindje op weg, bord 2 net begonnen
for (const s of [100, 60, 140, 45, 180, 26]) tabs[0].gooi(s);
await tabs[0].stuur();
tabs[1].gooi(81); await tabs[1].stuur();
ok(tabs.every((t) => t.id), 'twee wedstrijden op de borden');

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 1100 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const p = await ctx.newPage();
p.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout (beheer): ' + e.message); });
await p.goto(BASIS + '/inloggen');
await p.fill('#email', 'organisator@demo.nl'); await p.fill('#wachtwoord', 'darts123');
await p.click('button:has-text("Inloggen")'); await p.waitForURL('**/dashboard');

console.log('Beheer: live meekijken aanzetten');
await p.goto(BASIS + `/toernooien/${T}/scherm`);
ok(await zie(p.locator('[data-live-beheer="uit"]')), 'sectie "Live meekijken" (uit)');
await p.click('button:has-text("Live meekijken aanzetten")');
ok(await zie(p.locator('[data-live-beheer="aan"]')), 'staat aan');
const link = (await p.locator('[data-livelink]').textContent()).trim();
ok(/\/live\/[A-Z2-9]{6}$/.test(link), 'livelink: ' + link);
ok(await p.locator('[data-live-beheer] [data-qr-logo] svg').count() >= 1, 'QR-code bij de livelink');
ok(await p.locator('input[name="live_borden"]').isChecked(), 'instelling "Live borden" staat standaard aan');
if (SHOTS) await p.locator('[data-live-beheer]').screenshot({ path: `${SHOTS}/beheer-live.png` });
const pad = new globalThis.URL(link).pathname;

console.log('Telefoon: borden live');
const tel = await b.newContext({ ...devices['iPhone 13'], locale: 'nl-NL' });
const f = await tel.newPage();
f.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout (telefoon): ' + e.message); });
let ophaal = 0;
f.on('request', (q) => { if (q.url().includes('/rpc/live_ophalen')) ophaal++; });
await f.goto(BASIS + pad);
ok(await zie(f.locator('[data-livepagina]')), 'livepagina zonder login');
ok(await zie(f.locator('[data-live-indicator="aan"]'), 10000), 'LIVE-indicator: verbonden');
ok(await f.locator('[data-livebord]').count() === 2, 'twee borden');
const k1 = f.locator('[data-livebord="1"]');
const naamA = tabs[0].w.a.naam, naamB = tabs[0].w.b.naam;
ok((await k1.textContent()).includes(naamA) && (await k1.textContent()).includes(naamB), `bord 1: ${naamA} – ${naamB}`);
const restA = () => k1.locator('[data-lb-speler]').nth(0).locator('[data-lb-rest]').textContent();
ok((await restA()) === String(501 - 100 - 140 - 180), 'rest A: 81');
ok((await k1.locator('[data-aan="1"]').getAttribute('data-lb-speler')) === naamA, 'A is aan de beurt (pijl)');
ok((await k1.locator('[data-lb-laatste]').textContent()).includes('26'), 'laatste beurt: 26');
ok((await k1.textContent()).includes('Winnaarsronde'), 'ronde staat erbij');
await f.waitForTimeout(3000);   // eerste ophaalronde na verbinden afwachten
if (SHOTS) await f.screenshot({ path: `${SHOTS}/telefoon-borden.png` });

console.log('Tablet gooit → telefoon werkt bij zonder op te halen');
const voor = ophaal;
tabs[0].gooi(41, { darts: 2, dubbel: 1 });        // A gooit 81? nee: 41 → rest 40
await tabs[0].stuur();
await f.waitForFunction(() => document.querySelector('[data-livebord="1"] [data-lb-speler] [data-lb-rest]')?.textContent === '40', null, { timeout: 5000 }).catch(() => {});
ok((await restA()) === '40', 'rest A werkt bij naar 40');
for (const s of [60, 100, 85]) { tabs[1].gooi(s); await tabs[1].stuur(); }
await f.waitForTimeout(2000);
const k2 = f.locator('[data-livebord="2"]');
ok((await k2.locator('[data-lb-laatste]').textContent()).includes('85'), 'bord 2: laatste beurt 85');
ok(ophaal === voor, `geen live_ophalen per beurt (${ophaal - voor} keer opgehaald)`);

console.log('Detail van een wedstrijd');
await k1.click();
ok(await zie(f.locator('[data-live-detail]')), 'detail opent');
ok(await zie(f.locator('[data-detail-leg="1:1"]')), 'leg 1 met beurten');
ok((await f.locator('[data-detail-stats]').textContent()).includes('Gemiddelde'), 'statistieken van de wedstrijd');
tabs[0].gooi(0); await tabs[0].stuur();
tabs[0].gooi(40, { darts: 1, dubbel: 1 }); await tabs[0].stuur();   // B 0, A gooit 40 uit
await f.waitForTimeout(3500);
const legs = await f.locator('[data-live-detail] h3').allTextContents();
ok(legs.some((x) => x.includes('gewonnen door ' + naamA)), 'detail werkt bij: leg 1 gewonnen door ' + naamA);
if (SHOTS) await f.screenshot({ path: `${SHOTS}/telefoon-detail.png` });
await f.click('[aria-label="Sluiten"]');
ok(await k1.locator('[data-lb-legs]').first().textContent() === '1', 'bord 1: legs 1–0');

console.log('Publieksscherm: Live borden');
const sch = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'nl-NL' });
const s = await sch.newPage();
s.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout (scherm): ' + e.message); });
await s.goto(BASIS + `/scherm/${SCHERM}?pagina=live&voorbeeld=1`);
ok(await zie(s.locator('[data-pagina="live"]')), 'pagina "Live borden"');
ok((await s.locator('[data-titel]').textContent()) === 'Live borden', 'titel');
ok(await s.locator('.ps [data-livebord]').count() === 2, 'twee borden op het scherm');
ok(await zie(s.locator('[data-live-qr] svg')), 'QR-code naar de livepagina');
ok((await s.locator('[data-live-qr]').textContent()).includes(pad.slice(1)), 'met het adres eronder');
tabs[1].gooi(180); await tabs[1].stuur();
await s.waitForTimeout(2500);
ok((await s.locator('[data-livebord="2"] [data-lb-laatste]').textContent()).includes('180'), 'scherm werkt live bij (180)');
if (SHOTS) await s.screenshot({ path: `${SHOTS}/scherm-live-borden.png` });
await s.goto(BASIS + `/scherm/${SCHERM}?voorbeeld=1`);
await s.waitForTimeout(500);
const ids = await s.evaluate(() => document.querySelector('.ps-stippen')?.children.length ?? 0);
ok(ids >= 2, 'Live borden draait mee in de wisseling (' + ids + ' pagina\'s)');

console.log('Bevestigen → bord verdwijnt, statistieken verschijnen');
tabs[0].gooi(0); await tabs[0].stuur();
for (const [x, e] of [[180], [0], [180], [0], [141, { darts: 3, dubbel: 1 }]]) { tabs[0].gooi(x, e); }
await tabs[0].stuur();
ok(tabs[0].toestand().klaar, 'wedstrijd op bord 1 uitgespeeld');
await f.waitForTimeout(2000);
ok((await k1.getAttribute('data-status')) === 'uitgespeeld', 'telefoon: bord 1 "Uitgespeeld"');
const bv = await api('/bevestigen', tok1, { wedstrijd: tabs[0].id });
ok(bv.status === 200, 'tablet bevestigt');
await f.waitForFunction(() => !document.querySelector(`[data-livebord="1"][data-status="uitgespeeld"]`), null, { timeout: 8000 }).catch(() => {});
ok(await f.locator('[data-livebord="1"][data-status="uitgespeeld"]').count() === 0, 'bevestigd: uitgespeelde wedstrijd weg van bord 1');
ok(await zie(f.locator('[data-tab="statistieken"]'), 6000), 'tab Statistieken verschijnt');

console.log('Tabs');
await f.click('[data-tab="schema"]');
ok(await zie(f.locator('[data-live-schema]')), 'schema');
ok((await f.locator(`[data-schemavak] >> text=✓ ${naamA}`).count()) === 1, 'schema: winnaar met ✓');
if (SHOTS) await f.screenshot({ path: `${SHOTS}/telefoon-schema.png` });
await f.click('[data-tab="poules"]');
ok(await f.locator('[data-live-poules] [data-poule]').count() === 2, 'poules: twee');
await f.click('[data-tab="statistieken"]');
ok((await f.locator('[data-ranglijst="gemiddelde"] [data-plek="1"]').textContent()).includes(naamA), 'ranglijst gemiddelde: ' + naamA + ' bovenaan');
if (SHOTS) await f.screenshot({ path: `${SHOTS}/telefoon-statistieken.png` });

console.log('Uitzetten');
await p.goto(BASIS + `/toernooien/${T}/scherm`);
await p.click('button:has-text("Live meekijken uitzetten")');
ok(await zie(p.locator('[data-live-beheer="uit"]')), 'beheer: uit');
ok(await zie(f.locator('[data-live-weg]'), 6000), 'telefoon: "niet (meer) beschikbaar" zonder herladen');
await f.goto(BASIS + pad);
ok(await zie(f.locator('[data-live-weg]')), 'opnieuw openen: niet beschikbaar');
await s.goto(BASIS + `/scherm/${SCHERM}?pagina=live&voorbeeld=1`);
ok(await zie(s.locator('[data-pagina="live"]')) && await s.locator('[data-live-qr]').count() === 0, 'publieksscherm: Live borden zonder QR-code');

await b.close();
await org.from('toernooien').delete().eq('id', T);
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
