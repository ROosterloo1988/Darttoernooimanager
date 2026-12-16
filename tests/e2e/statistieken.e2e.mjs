// v2 fase 7 in de browser: statistieken per toernooi (ranglijsten, spelers, teams, per wedstrijd) en in de
// historie per speler, met "geen statistieken (handmatig gespeeld)" bij handmatige toernooien.
// Wedstrijden worden via de tablet-API gescoord (zoals op een tablet). Ontbrekende regels vult de pagina aan.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/statistieken.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate } from '../../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt } from '../../packages/dartlogica/src/x01.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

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


/** Een wedstrijd spelen: per leg de scores om en om (vanaf wie begint); een score gelijk aan de rest is uit. */
async function speel(token, legs, startspelers = null) {
  const a = await bord(token);
  const w = a.data.weergave.wedstrijd, rij = a.data.wedstrijd;
  const s = { begint: w.a.id, legStarts: [], beurten: [] };
  const partij = (d) => ({ id: d.id, leden: d.leden.length ? d.leden : [d.id] });
  const inv = () => ({ format: w.format, a: partij(w.a), b: partij(w.b), ...s });
  legs.forEach((scores, i) => {
    if (startspelers) s.legStarts.push({ set: 1, leg: i + 1, startspelers: startspelers(w) });
    for (const sc of scores) {
      const t = x01Toestand(inv());
      const rest = t.aan.rest[t.aan.deelnemer];
      const nb = nieuweBeurt(t, sc, sc === rest ? { darts: 3, dubbel: 1 } : t.aan.uitMogelijk ? { dubbel: 0 } : {});
      s.beurten.push({ id: randomUUID(), ...nb });
    }
  });
  const t = x01Toestand(inv());
  if (!t.klaar) throw new Error('wedstrijd niet uit: ' + JSON.stringify(t.fouten));
  const o = await api('/beurten', token, { wedstrijd: rij.id, versie: rij.versie, ...s });
  if (!o.data?.ok) throw new Error('opslaan: ' + JSON.stringify(o.data));
  const b = await api('/bevestigen', token, { wedstrijd: rij.id });
  if (b.status !== 200) throw new Error('bevestigen: ' + JSON.stringify(b.data));
  return { w, rij, t };
}

console.log('Enkel: twee wedstrijden op tablets (301)');
let r = await org.from('toernooien').insert({ eigenaar_id: user.id, naam: 'Statscup', datum: '2027-09-04', borden: 2, modus: 'tablet', status: 'inschrijving', formats: { ko: { start: 301 } } }).select('id').single();
const T = r.data.id;
for (const n of ['Anton', 'Berend', 'Chris', 'Daan', 'Emma', 'Femke', 'Gijs', 'Hanna']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Stats', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tok1 = await koppelTablet(T, 1), tok2 = await koppelTablet(T, 2);
await startenMetKnockout(T);
const m1 = await speel(tok1, [[100, 60, 140, 60, 61], [60, 180, 45, 81, 26, 40]]);
const m2 = await speel(tok2, [[180, 0, 121], [100, 60, 100, 60, 101], [140, 0, 100, 0, 61]]);
const naamA1 = m1.w.a.naam, naamA2 = m2.w.a.naam;
ok(m1.t.winnaar === m1.w.a.id && m2.t.winnaar === m2.w.a.id, 'gespeeld: ' + naamA1 + ' en ' + naamA2 + ' winnen');

console.log('Koppels: één wedstrijd (301)');
r = await org.from('toernooien').insert({ eigenaar_id: user.id, naam: 'Koppelstats', datum: '2027-09-05', borden: 1, modus: 'tablet', type: 'koppels', status: 'inschrijving', formats: { ko: { start: 301 } } }).select('id').single();
const K = r.data.id;
for (const [x, y] of [['Ina', 'Jan'], ['Kees', 'Lot'], ['Mia', 'Nol'], ['Olga', 'Piet'], ['Quin', 'Rik'], ['Sam', 'Tom'], ['Uma', 'Vic'], ['Wim', 'Xan']]) {
  await org.rpc('koppel_toevoegen', { p_toernooi: K, p_naam1: x + ' Ks', p_naam2: y + ' Ks', p_team: null, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tk = await koppelTablet(K, 1);
await startenMetKnockout(K);
const mk = await speel(tk, [[100, 60, 140, 45, 61], [60, 180, 0, 100, 0, 21]], (w) => ({ [w.a.id]: w.a.leden[0], [w.b.id]: w.b.leden[0] }));
ok(mk.t.klaar, 'koppelwedstrijd gespeeld');

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: SHOTS ? 1500 : 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const p = await ctx.newPage();
p.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
const shot = async (naam) => { if (SHOTS) { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/${naam}.png` }); } };
await p.goto(BASIS + '/inloggen');
await p.fill('#email', 'organisator@demo.nl'); await p.fill('#wachtwoord', 'darts123');
await p.click('button:has-text("Inloggen")'); await p.waitForURL('**/dashboard');

console.log('Statistieken van het toernooi');
await p.goto(BASIS + `/toernooien/${T}`);
ok(await zie(p.locator('a', { hasText: 'Statistieken' })), 'tab "Statistieken" bij een tablettoernooi');
await p.locator('a', { hasText: 'Statistieken' }).first().click();
await p.waitForURL('**/statistieken');
ok(await zie(p.locator('[data-statistieken]', { hasText: '2 wedstrijden op een tablet gescoord en bevestigd' })), '2 wedstrijden gescoord en bevestigd');
const gem = p.locator('[data-ranglijst="gemiddelde"] [data-plek="1"]');
ok(await zie(gem), 'ranglijst gemiddelde: ' + (await gem.innerText()).replace(/\s+/g, ' '));
ok((await p.locator('[data-ranglijst="n180"] li').count()) === 2, "180's: twee spelers (" + naamA1 + ', ' + naamA2 + ')');
ok(await zie(p.locator('[data-ranglijst="hoogsteFinish"] [data-plek="1"]', { hasText: '121' })), 'hoogste finish: 121');
ok(await zie(p.locator('[data-ranglijst="kortsteLeg"] [data-plek="1"]', { hasText: `${naamA2}` })) && await zie(p.locator('[data-ranglijst="kortsteLeg"] [data-plek="1"]', { hasText: '6 darts' })), 'kortste leg: ' + naamA2 + ' in 6 darts (180, 121)');
const spelersRijen = p.locator('[data-spelers-tabel] [data-statrij]');
ok(await spelersRijen.count() === 4, 'spelerstabel: 4 spelers');
const rijA2 = p.locator(`[data-spelers-tabel] [data-statrij="${naamA2}"]`);
ok((await rijA2.locator('[data-n180]').innerText()) === '1' && (await rijA2.locator('[data-hf]').innerText()) === '121', naamA2 + ': 1× 180, hoogste uit 121');
const verliezer2 = m2.w.b.naam;
ok((await p.locator(`[data-spelers-tabel] [data-statrij="${verliezer2}"] [data-kl]`).innerText()) === '9', verliezer2 + ': kortste leg 9 (zijn gewonnen leg: 100, 100, 101)');
ok(await p.locator('[data-wedstrijden] [data-wedstrijd]').count() === 2, 'per wedstrijd: 2');
await p.locator('[data-wedstrijden] summary').first().click();
ok(await zie(p.locator('[data-wedstrijden] details[open] [data-stattabel] [data-statrij]')), 'wedstrijd openklappen: tabel per speler');
await shot('01-toernooi-statistieken');

console.log('Aanvullen: regels van een bevestigde wedstrijd ontbreken');
await beheer.from('wedstrijd_statistieken').delete().eq('wedstrijd_id', m1.rij.id);
await p.reload();
ok(await spelersRijen.count() === 4, 'pagina toont nog steeds 4 spelers');
ok((await beheer.from('wedstrijd_statistieken').select('id').eq('wedstrijd_id', m1.rij.id)).data.length === 2, 'regels opnieuw berekend en opgeslagen');

console.log('Koppels: teams en spelers');
await p.goto(BASIS + `/toernooien/${K}/statistieken`);
ok(await zie(p.locator('[data-teams-tabel] [data-statrij]')), 'teamtabel');
ok(await p.locator('[data-teams-tabel] [data-statrij]').count() === 2 && await p.locator('[data-spelers-tabel] [data-statrij]').count() === 4, '2 teams, 4 spelers');
ok(await p.locator('[data-spelers-tabel] [data-kl]').count() === 0, 'kortste leg alleen bij de teams');
ok(await zie(p.locator('[data-teams] [data-ranglijst="kortsteLeg"] [data-plek="1"]', { hasText: mk.w.a.naam })), 'ranglijst kortste leg per team: ' + mk.w.a.naam);
ok(await p.locator('[data-ranglijst="kortsteLeg"]').count() === 1, 'kortste leg alleen als teamranglijst');
await p.locator('[data-wedstrijden] summary').first().click();
ok(await p.locator('[data-wedstrijden] details[open] [data-statrij]').count() === 6, 'per wedstrijd: team + beide spelers, voor beide koppels');
await shot('02-koppels-statistieken');

console.log('Historie per speler');
const persoon = m2.w.a.id;
await p.goto(BASIS + `/spelers/${persoon}`);
const statKaart = p.locator('[data-speler-statistieken]');
ok(await zie(statKaart.locator('[data-statrij="Statscup"]')), 'statistieken per toernooi: Statscup');
ok(await zie(statKaart.locator('[data-statrij="Totaal"] [data-n180]', { hasText: '1' })), 'totaalregel');
await shot('03-speler-statistieken');
const lid = mk.w.a.leden[0];
await p.goto(BASIS + `/spelers/${lid}`);
ok(await zie(p.locator('[data-speler-statistieken] [data-statrij="Koppelstats"]')), 'koppelspeler: eigen statistieken in het koppeltoernooi');
await p.goto(BASIS + `/spelers/${lid}?soort=enkel`).catch(() => null);
ok(await zie(p.locator('[data-speler-statistieken] [data-geen-statistieken]')) || (await p.locator('[data-speler-statistieken] [data-statrij="Koppelstats"]').count()) === 0, 'filter enkel: koppeltoernooi telt niet mee');

console.log('Handmatig gespeeld');
const hist = (await org.from('toernooi_resultaten').select('persoon_id').limit(1)).data;
await p.goto(BASIS + `/spelers/${hist[0].persoon_id}`);
ok(await zie(p.locator('[data-speler-statistieken] [data-geen-statistieken]')), 'speler zonder tabletwedstrijden: "nog geen statistieken"');
ok(await zie(p.locator('[data-gem-toernooi]', { hasText: 'geen statistieken (handmatig gespeeld)' })), 'per toernooi: "geen statistieken (handmatig gespeeld)", geen nullen');
await shot('04-speler-handmatig');
const handmatig = (await org.from('toernooien').select('id').eq('modus', 'handmatig').limit(1)).data[0].id;
await p.goto(BASIS + `/toernooien/${handmatig}`);
ok(await p.locator('nav a', { hasText: 'Statistieken' }).count() === 0, 'handmatig toernooi: geen tab Statistieken');
await p.goto(BASIS + `/toernooien/${handmatig}/statistieken`);
ok(await zie(p.locator('[data-geen-statistieken]')), 'en de pagina zegt dat er geen statistieken zijn');

await b.close();
for (const id of [T, K]) await org.from('toernooien').delete().eq('id', id);
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
