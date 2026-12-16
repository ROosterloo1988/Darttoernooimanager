// v2 fase 7: statistieken van tabletwedstrijden via de echte API.
// Na elke opgeslagen beurtenlijst staan de regels in wedstrijd_statistieken (ook na ongedaan maken), de waarden
// kloppen met @dart/logica/statistieken, alleen bevestigde wedstrijden tellen, en RLS: alleen wie het toernooi
// mag bedienen leest ze; schrijven kan niet rechtstreeks.
// Gebruik: npx supabase db reset && (cd apps/web && npx next start -p 3000) && node tests/statistieken-api.test.mjs
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve } from '../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt, laatsteOngedaan } from '../packages/dartlogica/src/x01.ts';
import { totaal } from '../packages/dartlogica/src/statistieken.ts';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const APP = process.env.APP_URL || 'http://localhost:3000';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
async function api(pad, token, body = {}) {
  const r = await fetch(APP + '/api/bord' + pad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), 'X-Forwarded-For': '10.8.' + Math.floor(Math.random() * 250) + '.1' },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const bord = (token) => api('', token, { status: { online: true } });

const org = createClient(URL, KEY, opts);
// alleen voor de test: de wedstrijdtafel/server die de wedstrijd aanpast nabootsen
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const beheer = createClient(URL, SERVICE, opts);
{ const { error } = await org.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' }); if (error) throw error; }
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


async function login(email) {
  const c = createClient(URL, KEY, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: 'darts123' });
  if (error) throw new Error(email + ': ' + error.message);
  return c;
}
const stats = async (wid) => (await beheer.from('wedstrijd_statistieken').select('*').eq('wedstrijd_id', wid)).data;

console.log('Toernooi in de knock-out (501)');
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Statstest', datum: '2027-08-01', borden: 2, modus: 'tablet', status: 'inschrijving', formats: { ko: { start: 501 } },
}).select('id').single();
const T = r.data.id;
for (const n of ['Ada', 'Bas', 'Cor', 'Dop', 'Eli', 'Fik', 'Gon', 'Hub']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Stat', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tok1 = await koppelTablet(T, 1);
await startenMetKnockout(T);
let a = await bord(tok1);
const w = a.data.weergave.wedstrijd, rij = a.data.wedstrijd;
const A = w.a.id, B = w.b.id;
const tab = tablet(tok1, rij, w);
tab.s.begint = A;
await tab.stuur();
ok((await stats(rij.id)).length === 2, 'na "wie begint": een regel per speler (nog leeg)');

console.log('Beurten → statistieken');
// leg 1: A 100 140 180 81 (2 darts, 1 op dubbel); B 60 45 26
for (const [s, x] of [[100], [60], [140], [45], [180], [26], [81, { darts: 2, dubbel: 1 }]]) tab.gooi(s, x);
await tab.stuur();
let rs = await stats(rij.id);
let ra = rs.find((x) => x.deelnemer === A), rb = rs.find((x) => x.deelnemer === B);
ok(ra.persoon_id === A && rb.persoon_id === B, 'enkel: persoon = speler');
ok(ra.punten === 501 && ra.darts === 11 && ra.n180 === 1 && ra.n140 === 1 && ra.n100 === 1, 'A: 501 in 11 darts, 180, 140+, 100+');
ok(ra.hoogste_finish === 81 && ra.checkouts === 1 && ra.darts_op_dubbel === 1 && ra.kortste_leg === 11 && ra.legs_gewonnen === 1, 'A: finish 81, 1/1 op dubbel, kortste leg 11');
ok(rb.punten === 131 && rb.darts === 9 && rb.kortste_leg === null && rb.hoogste_finish === null, 'B: 131 in 9 darts, geen finish en geen kortste leg');
ok(ra.first9_punten === 420 && ra.first9_darts === 9, 'A first 9: 420 in 9 darts');

console.log('Ongedaan maken werkt door');
tab.gooi(180); // leg 2, B begint
await tab.stuur();
ok((await stats(rij.id)).find((x) => x.deelnemer === B).n180 === 1, 'B gooit 180 → 1× 180');
tab.s.beurten = laatsteOngedaan(tab.s.beurten);
await tab.stuur();
rs = await stats(rij.id);
ok(rs.find((x) => x.deelnemer === B).n180 === 0 && rs.find((x) => x.deelnemer === B).punten === 131, 'ongedaan: 180 weer weg');

console.log('Alleen bevestigde wedstrijden tellen');
const zicht = async () => (await org.from('wedstrijd_statistieken').select('id, wedstrijden!inner(status)').eq('toernooi_id', T).eq('wedstrijden.status', 'bevestigd')).data.length;
ok(await zicht() === 0, 'nog niet bevestigd: niet in de ranglijsten');
// leg 2 (B begint): A 180 180 141 = 9 darts; B 0 0
for (const [x, e] of [[0], [180], [0], [180], [0], [141, { darts: 3, dubbel: 1 }]]) tab.gooi(x, e);
ok(tab.toestand().klaar, 'A wint 2–0');
await tab.stuur();
const bv = await api('/bevestigen', tok1, { wedstrijd: rij.id });
ok(bv.status === 200, 'bevestigd');
ok(await zicht() === 2, 'bevestigd: telt mee');
rs = await stats(rij.id);
ra = rs.find((x) => x.deelnemer === A);
const t = tab.toestand();
ok(Math.abs(totaal([{ ...ra, persoon: ra.persoon_id }]).gemiddelde - t.stats[A].gemiddelde) < 0.01, 'gemiddelde gelijk aan de samenvatting op de tablet (' + t.stats[A].gemiddelde + ')');
ok(ra.legs_gewonnen === 2 && ra.kortste_leg === 9, 'A: 2 legs, kortste leg 9 (180 180 141)');

console.log('Beveiliging');
const anon = createClient(URL, KEY, opts);
ok(((await anon.from('wedstrijd_statistieken').select('id').eq('toernooi_id', T)).data ?? []).length === 0, 'anoniem: niets te lezen');
const ander = await login('bullseye@demo.nl');
ok(((await ander.from('wedstrijd_statistieken').select('id').eq('toernooi_id', T)).data ?? []).length === 0, 'andere organisator: niets te lezen');
const ins = await org.from('wedstrijd_statistieken').insert({ wedstrijd_id: rij.id, toernooi_id: T, deelnemer: A, punten: 9999 });
ok(!!ins.error, 'rechtstreeks schrijven geweigerd');
const upd = await org.from('wedstrijd_statistieken').update({ punten: 9999 }).eq('wedstrijd_id', rij.id).select('id');
ok((upd.data ?? []).length === 0, 'rechtstreeks wijzigen geweigerd');
const rpc = await org.rpc('statistieken_aanvullen', { p_wedstrijd: rij.id, p_regels: [] });
ok(!!rpc.error, 'statistieken_aanvullen alleen voor de server');
const rpc2 = await org.rpc('_statistieken_zetten', { w: null, p_regels: [] });
ok(!!rpc2.error, 'hulpfunctie niet aan te roepen');
const vreemd = await beheer.rpc('statistieken_aanvullen', { p_wedstrijd: rij.id, p_regels: [{ deelnemer: 'iemand-anders', persoon: null, punten: 1, darts: 3, first9_punten: 0, first9_darts: 0, n180: 0, n140: 0, n100: 0, checkouts: 0, darts_op_dubbel: 0, legs_gewonnen: 0 }] });
ok(!vreemd.error && (await stats(rij.id)).length === 0, 'regels van een deelnemer buiten de wedstrijd worden genegeerd');

await org.from('toernooien').delete().eq('id', T);
ok((await beheer.from('wedstrijd_statistieken').select('id').eq('toernooi_id', T)).data.length === 0, 'toernooi weg: statistieken weg');
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
