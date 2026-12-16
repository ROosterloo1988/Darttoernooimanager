// v2 fase 4: scoren op de tablet via de echte API (/api/bord/beurten en /api/bord/bevestigen).
// Wie begint, beurten opslaan (idempotent), versieconflict, ongeldige beurten, vreemd bord, ongedaan maken over legs,
// formats per fase, uitslag bevestigen → winnaar in de stand en de volgende wedstrijd, en koppels (A1, B1, A2, B2).
// Gebruik: npx supabase db reset && (cd apps/web && npx next start -p 3000) && node tests/scoren-api.test.mjs
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve } from '../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt, laatsteOngedaan, corrigeer } from '../packages/dartlogica/src/x01.ts';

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

console.log('Toernooi: tablets, knock-out 301 (formats per fase)');
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Scoortest', datum: '2027-03-01', borden: 2, modus: 'tablet', status: 'inschrijving',
  formats: { ko: { start: 301 }, finale: { start: 301, sets: 3 } },
}).select('id').single();
ok(!r.error, 'toernooi met formats per fase');
const T = r.data.id;
for (const n of ['Anna', 'Bert', 'Carla', 'Dirk', 'Els', 'Frank', 'Gea', 'Henk']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Score', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tok1 = await koppelTablet(T, 1), tok2 = await koppelTablet(T, 2);
await startenMetKnockout(T);
let a = await bord(tok1);
const w = a.data.weergave.wedstrijd;
let rij = a.data.wedstrijd;
ok(w.format.start === 301 && w.format.uit === 'double' && w.format.legs === 3, 'format uit de fase "ko": 301, double out, best of 3');
ok(rij && rij.status === 'klaar' && rij.beurten.length === 0 && rij.begint === null, 'wedstrijd klaargezet, nog zonder beurten');
const rij2 = (await bord(tok2)).data.wedstrijd;

console.log('Wie begint');
const tab = tablet(tok1, rij, w);
ok(tab.toestand().nodig === 'begint', 'eerst kiezen wie begint');
tab.s.begint = w.a.id;
a = await tab.stuur();
ok(a.status === 200 && a.data.ok && a.data.wedstrijd.status === 'bezig' && a.data.wedstrijd.begint === w.a.id, 'begint opgeslagen, wedstrijd bezig');

console.log('Beurten');
tab.gooi(100); tab.gooi(60); tab.gooi(140);
a = await tab.stuur();
ok(a.status === 200 && a.data.wedstrijd.beurten.length === 3, '3 beurten opgeslagen');
let db = (await org.from('beurten').select('score, rest_voor, bust').eq('wedstrijd_id', rij.id).order('volgnr')).data;
ok(db.length === 3 && db[2].rest_voor === 201 && db[2].score === 140, 'server rekent de rest zelf na (201 → 61)');
const v1 = tab.s.versie;
a = await tab.stuur();
ok(a.status === 200 && a.data.ok && (await org.from('beurten').select('id').eq('wedstrijd_id', rij.id)).data.length === 3, 'opnieuw sturen maakt niets dubbel');
ok(tab.s.versie === v1, '…en verhoogt de versie niet');

console.log('Ongeldig');
const oud = tab.s.beurten;
tab.gooi(179);
a = await tab.stuur();
ok(a.status === 400, 'onmogelijke score (179): 400');
tab.s.beurten = oud;
tab.gooi(60); // B: 241 → 181
tab.gooi(100, { dubbel: 0 }); // A rest 61: bust
a = await tab.stuur();
db = (await org.from('beurten').select('bust').eq('wedstrijd_id', rij.id).order('volgnr')).data;
ok(a.status === 200 && db.at(-1).bust === true, 'bust wordt als bust opgeslagen');
const verkeerd = { ...tab.s, beurten: [...tab.s.beurten, { id: randomUUID(), set: 1, leg: 1, nr: 99, deelnemer: w.a.id, persoon: w.a.id, score: 20 }] };
a = await api('/beurten', tok1, { wedstrijd: rij.id, ...verkeerd });
ok(a.status === 400, 'beurt buiten de volgorde: 400');
a = await api('/beurten', tok2, { wedstrijd: rij.id, versie: tab.s.versie, begint: tab.s.begint, legStarts: [], beurten: tab.s.beurten });
ok(a.status === 403, 'tablet van bord 2 kan bord 1 niet scoren (403)');
ok((await api('/teller', tok1, { wedstrijd: rij.id, persoon: null })).status === 200 && (await bord(tok1)).data.wedstrijd.versie === tab.s.versie, 'tellerkeuze geeft geen nieuwe versie (botst niet met beurten)');
await beheer.from('wedstrijden').update({ versie: tab.s.versie + 1 }).eq('id', rij.id);
a = await api('/beurten', tok1, { wedstrijd: rij.id, versie: tab.s.versie, begint: tab.s.begint, legStarts: [], beurten: [...tab.s.beurten, { id: randomUUID(), ...nieuweBeurt(tab.toestand(), 0, { dubbel: 0 }) }] });
ok(a.status === 200 && a.data.ok === false && a.data.reden === 'versie' && a.data.wedstrijd.versie === tab.s.versie + 1, 'oude versie: conflict met de stand van de server');
tab.s.versie = a.data.wedstrijd.versie; // zoals de tablet: de stand van de server overnemen
a = await api('/bevestigen', tok1, { wedstrijd: rij.id });
ok(a.status === 409, 'bevestigen kan pas als de wedstrijd uit is');

console.log('Leg uitgooien en ongedaan maken over legs');
tab.gooi(0, { dubbel: 0 }); // B (rest 181)
tab.gooi(61, { darts: 2, dubbel: 1 }); // A gooit uit
a = await tab.stuur();
let legs = (await org.from('wedstrijd_legs').select('set_nr, leg_nr, winnaar, darts').eq('wedstrijd_id', rij.id).order('leg_nr')).data;
ok(a.data.wedstrijd.legs_a === 1 && legs[0].winnaar === w.a.id && legs[0].darts === 11, 'leg 1 voor A, in 11 darts (3 + 3 + 3 bust + 2)');
ok(tab.toestand().aan.deelnemer === w.b.id && tab.toestand().aan.leg === 2, 'leg 2: B begint (beginner wisselt)');
tab.gooi(45);
await tab.stuur();
tab.s.beurten = laatsteOngedaan(tab.s.beurten); await tab.stuur();
tab.s.beurten = laatsteOngedaan(tab.s.beurten); a = await tab.stuur();
ok(a.data.wedstrijd.legs_a === 0 && tab.toestand().aan.leg === 1 && tab.toestand().aan.rest[w.a.id] === 61, 'twee keer ongedaan: terug in leg 1, A staat weer op 61');
db = (await org.from('beurten').select('ongedaan').eq('wedstrijd_id', rij.id)).data;
ok(db.filter((x) => x.ongedaan).length === 2, 'ongedaan gemaakte beurten blijven bewaard (gemarkeerd)');
ok((await org.from('wedstrijd_legs').select('leg_nr').eq('wedstrijd_id', rij.id)).data.every((l) => l.leg_nr === 1), 'leg 2 is weer weg');
tab.gooi(61, { darts: 3, dubbel: 2 });
await tab.stuur();

console.log('Wedstrijd uitspelen en bevestigen');
tab.legVoor(w.a.id);
a = await tab.stuur();
ok(a.status === 200 && a.data.wedstrijd.status === 'uitgespeeld' && a.data.wedstrijd.winnaar === w.a.id && a.data.wedstrijd.legs_a === 2, 'A wint 2–0: uitgespeeld');
ok(a.data.wedstrijd.legs_b === 0, 'stand in legs: 2–0');
console.log('Correctie achteraf');
const eerste = tab.s.beurten.find((x) => !x.ongedaan && x.nr === 0 && x.leg === 1);
let c = corrigeer(tab.inv(), eerste.id, 99);  // leg 1 zou dan niet meer uit zijn, terwijl leg 2 al gespeeld is
ok(typeof c === 'string', 'correctie die de rest onmogelijk maakt wordt geweigerd');
c = corrigeer(tab.inv(), eerste.id, 100);
ok(Array.isArray(c), 'correctie die past wordt geaccepteerd');

let h = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
ok(koResolve(normaliseer(h.stand)).map[w.sleutel].winner == null, 'nog niet in de toernooistand zonder bevestiging');
a = await api('/bevestigen', tok1, { wedstrijd: rij.id });
ok(a.status === 200 && a.data.ok, 'uitslag bevestigd');
h = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
ok(koResolve(normaliseer(h.stand)).map[w.sleutel].winner === w.a.id, 'winnaar staat in de knock-out');
const stap = (await org.from('toernooi_stappen').select('label').eq('toernooi_id', T).order('id', { ascending: false }).limit(1)).data;
ok(stap?.[0]?.label?.startsWith('Bord 1 (tablet):') && stap[0].label.includes('wint 2–0'), 'stap in de geschiedenis: "Bord 1 (tablet): … wint 2–0 …"');
a = await api('/bevestigen', tok1, { wedstrijd: rij.id });
ok(a.status === 200, 'nog een keer bevestigen is onschuldig');
const status = (await org.from('wedstrijden').select('status').eq('id', rij.id).single()).data.status;
ok(status === 'bevestigd', 'wedstrijd bevestigd');
a = await tab.stuur();
ok(a.data.ok === false && ['bevestigd', 'vervallen'].includes(a.data.reden), 'na bevestigen geen beurten meer');
a = await bord(tok1);
ok(a.data.weergave.soort !== 'wedstrijd' || a.data.weergave.wedstrijd.sleutel !== w.sleutel, 'bord 1 gaat door naar de volgende wedstrijd (of wacht)');

console.log('Tweede bord: ook uitspelen → de winnaars komen tegen elkaar');
a = await bord(tok2);
const w2 = a.data.weergave.wedstrijd;
const tab2 = tablet(tok2, rij2, w2);
tab2.s.begint = w2.b.id;
tab2.legVoor(w2.b.id); tab2.legVoor(w2.b.id);
a = await tab2.stuur();
ok(a.data.wedstrijd?.status === 'uitgespeeld' && a.data.wedstrijd.winnaar === w2.b.id, 'bord 2: B wint');
ok((await api('/bevestigen', tok2, { wedstrijd: rij2.id })).status === 200, 'bord 2 bevestigd');

console.log('Koppels: werpvolgorde A1, B1, A2, B2');
r = await org.from('toernooien').insert({ eigenaar_id: user.id, naam: 'Scoortest koppels', datum: '2027-03-02', borden: 1, modus: 'tablet', type: 'koppels', status: 'inschrijving', formats: { ko: { start: 301 } } }).select('id').single();
const K = r.data.id;
for (const [x, y] of [['Aa', 'Ab'], ['Ba', 'Bb'], ['Ca', 'Cb'], ['Da', 'Db'], ['Ea', 'Eb'], ['Fa', 'Fb'], ['Ga', 'Gb'], ['Ha', 'Hb']]) {
  await org.rpc('koppel_toevoegen', { p_toernooi: K, p_naam1: x + ' Sc', p_naam2: y + ' Sc', p_team: null, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tk = await koppelTablet(K, 1);
await startenMetKnockout(K);
a = await bord(tk);
const wk = a.data.weergave.wedstrijd;
const wkId = a.data.wedstrijd.id;
const tk2 = tablet(tk, a.data.wedstrijd, wk);
tk2.s.begint = wk.a.id;
ok(tk2.toestand().nodig === 'startspelers', 'koppels: per leg kiezen wie van elk koppel begint');
tk2.s.legStarts = [{ set: 1, leg: 1, startspelers: { [wk.a.id]: wk.a.leden[1], [wk.b.id]: wk.b.leden[0] } }];
const volgorde = [];
for (const s of [60, 60, 60, 60]) { volgorde.push(tk2.toestand().aan.persoon); tk2.gooi(s); }
ok(volgorde.join() === [wk.a.leden[1], wk.b.leden[0], wk.a.leden[0], wk.b.leden[1]].join(), 'volgorde: A2, B1, A1, B2 (vanaf de gekozen startspelers)');
a = await tk2.stuur();
ok(a.status === 200 && a.data.ok && a.data.wedstrijd.beurten.length === 4, 'koppelbeurten opgeslagen');
const rest = tk2.toestand().aan.rest[wk.a.id];
ok(rest === 181, 'rest per koppel (301 − 60 − 60 = 181)');
const fout = { ...tk2.s, beurten: [...tk2.s.beurten, { id: randomUUID(), set: 1, leg: 1, nr: 4, deelnemer: wk.a.id, persoon: wk.a.leden[0], score: 20 }] };
a = await api('/beurten', tk, { wedstrijd: wkId, ...fout });
ok(a.status === 400, 'verkeerde speler van het koppel: 400 (A2 is aan de beurt)');
const sp = (await org.from('beurten').select('persoon_id').eq('wedstrijd_id', wkId)).data;
ok(new Set(sp.map((x) => x.persoon_id)).size === 4, 'beurten per persoon vastgelegd (voor de statistiek)');

console.log('Opruimen');
for (const id of [T, K]) {
  const d = await org.rpc('toernooi_verwijderen', { p_toernooi: id });
  if (d.error) await org.from('toernooien').delete().eq('id', id);
}
ok((await org.from('toernooien').select('id').in('id', [T, K])).data.length === 0, 'testtoernooien verwijderd');

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
