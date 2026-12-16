// v2 fase 5: poules scoren op de tablet via de echte API.
// Poulewedstrijden in schemavolgorde, uitslag bevestigen → uitslag in de stand, volgende poulewedstrijd,
// automatische eindstand na de laatste wedstrijd, handmatig aantikken wint, en daarna de knock-out.
// Gebruik: npx supabase db reset && (cd apps/web && npx next start -p 3000) && node tests/poules-api.test.mjs
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normaliseer, poulesLoten, plaatsTikkenHandmatig, koGenerate } from '../packages/dartlogica/src/index.ts';
import { pouleWedstrijden, pouleStand } from '../packages/dartlogica/src/poulestand.ts';
import { x01Toestand, nieuweBeurt } from '../packages/dartlogica/src/x01.ts';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const APP = process.env.APP_URL || 'http://localhost:3000';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
async function api(pad, token, body = {}) {
  const r = await fetch(APP + '/api/bord' + pad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), 'X-Forwarded-For': '10.7.' + Math.floor(Math.random() * 250) + '.1' },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const bord = (token) => api('', token, { status: { online: true } });

const org = createClient(URL, KEY, opts);
{ const { error } = await org.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' }); if (error) throw error; }
const { data: { user } } = await org.auth.getUser();
const huidig = async (T) => (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
async function opslaan(T, versie, st, label = 'test') {
  const r = await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: versie, p_stand: st, p_label: label });
  if (r.error || !r.data.ok) throw new Error('opslaan: ' + (r.error?.message ?? JSON.stringify(r.data)));
}

/** Tablet die een hele wedstrijd uitspeelt (301: 180 + 121) en bevestigt. */
async function speelUit(token, winnaarKant = 'a') {
  const d = (await bord(token)).data;
  const w = d.weergave.huidig, rij = d.wedstrijd;
  if (!w || !rij || rij.sleutel !== w.sleutel) return null;
  const s = { versie: rij.versie, begint: w.a.id, legStarts: [], beurten: [] };
  const partij = (x) => ({ id: x.id, leden: x.leden.length ? x.leden : [x.id] });
  const inv = () => ({ format: w.format, a: partij(w.a), b: partij(w.b), begint: s.begint, legStarts: s.legStarts, beurten: s.beurten });
  const winnaar = winnaarKant === 'a' ? w.a.id : w.b.id;
  for (let i = 0; i < 40; i++) {
    const t = x01Toestand(inv());
    if (t.klaar || !t.aan) break;
    const rest = t.aan.rest[t.aan.deelnemer];
    const nb = t.aan.deelnemer !== winnaar ? nieuweBeurt(t, 0, t.aan.uitMogelijk ? { dubbel: 0 } : {})
      : rest === 301 ? nieuweBeurt(t, 180) : nieuweBeurt(t, rest, { darts: 3, dubbel: 1 });
    s.beurten.push({ id: randomUUID(), ...nb });
  }
  const r = await api('/beurten', token, { wedstrijd: rij.id, versie: s.versie, begint: s.begint, legStarts: [], beurten: s.beurten });
  if (r.data?.wedstrijd?.status !== 'uitgespeeld') throw new Error('niet uitgespeeld: ' + JSON.stringify(r.data).slice(0, 200));
  const b = await api('/bevestigen', token, { wedstrijd: rij.id });
  return { w, winnaar, bevestigd: b.status === 200, b };
}

console.log('Toernooi met tablets: poules op 301');
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Pouletest', datum: '2027-05-01', borden: 2, modus: 'tablet', status: 'inschrijving',
  formats: { poule: { start: 301 }, ko: { start: 501 } },
}).select('id').single();
const T = r.data.id;
for (const n of ['Ali', 'Bo', 'Cy', 'Do', 'Ev', 'Fi', 'Gu', 'Ha']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Poule', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const koppel = async (n) => (await api('/koppelen', null, { code: (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: n })).data.code })).data.token;
const tok1 = await koppel(1), tok2 = await koppel(2);
let s = (await org.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
await org.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
let h = await huidig(T);
let st = normaliseer(h.stand);
poulesLoten(st, [4, 4], () => 0.42);
st.phase = 'poolplay';
await opslaan(T, h.versie, st, 'poules');
const p1 = st.pools.findIndex((p) => p.board === 1), p2 = st.pools.findIndex((p) => p.board === 2);
const naam1 = st.pools[p1].name, naam2 = st.pools[p2].name;

console.log('Bord 1 speelt zijn poule in schemavolgorde');
let a = await bord(tok1);
ok(a.data.weergave.soort === 'poules' && a.data.weergave.huidig?.sleutel === `P:${naam1}:1`, `eerste wedstrijd: P:${naam1}:1`);
ok(a.data.wedstrijd?.sleutel === `P:${naam1}:1` && a.data.wedstrijd.status === 'klaar', 'klaargezet voor de tablet');
ok(a.data.wedstrijd.format.start === 301 && a.data.weergave.huidig.ronde === `Poule ${naam1} · wedstrijd 1 van 6`, 'format van de poulefase (301) en "wedstrijd 1 van 6"');
const schema = pouleWedstrijden(st.pools[p1]);
ok(a.data.weergave.huidig.teller?.id === schema[0].teller, 'teller volgens het poule-schema');

let u = await speelUit(tok1, 'a');
ok(u?.bevestigd, 'wedstrijd 1 uitgespeeld en bevestigd');
h = await huidig(T);
st = normaliseer(h.stand);
const u1 = st.pools[p1].uitslagen?.['1'];
ok(u1 && u1.w === schema[0].a && u1.la === 2 && u1.lb === 0, 'uitslag in de stand: 2–0');
ok(u1.da > 0 && u1.pa === 602 && u1.db > 0, 'met punten en darts (voor het gemiddelde)');
const stap = (await org.from('toernooi_stappen').select('label').eq('toernooi_id', T).order('id', { ascending: false }).limit(1)).data[0];
ok(stap.label.startsWith(`Bord 1 (tablet, poule ${naam1}):`) && stap.label.includes('wint 2–0'), 'logboek: ' + stap.label);
a = await bord(tok1);
ok(a.data.weergave.huidig?.sleutel === `P:${naam1}:2` && a.data.wedstrijd?.sleutel === `P:${naam1}:2`, 'tablet gaat door naar wedstrijd 2');
ok(a.data.weergave.poules[0].schema[0].uitslag === '2–0', 'schema op de tablet toont de uitslag');
const oud = (await org.from('wedstrijden').select('status').eq('toernooi_id', T).eq('sleutel', `P:${naam1}:1`).single()).data;
ok(oud.status === 'bevestigd', 'wedstrijd 1 blijft bevestigd');

console.log('Ongedaan maken aan de tafel');
r = await org.rpc('stand_ongedaan', { p_toernooi: T });
ok(!r.error, 'wedstrijdtafel: laatste stap ongedaan gemaakt');
a = await bord(tok1);
ok(a.data.weergave.huidig?.sleutel === `P:${naam1}:1` && a.data.wedstrijd?.status === 'uitgespeeld', 'wedstrijd 1 terug op de tablet, opnieuw te bevestigen');
ok((await api('/bevestigen', tok1, { wedstrijd: a.data.wedstrijd.id })).status === 200, 'opnieuw bevestigd');

console.log('Ongedaan aan de tafel terwijl de volgende wedstrijd al bezig is');
a = await bord(tok1);
const w2 = a.data.wedstrijd;
ok(w2?.sleutel === `P:${naam1}:2`, 'wedstrijd 2 op het bord');
r = await api('/beurten', tok1, { wedstrijd: w2.id, versie: w2.versie, begint: a.data.weergave.huidig.a.id, legStarts: [], beurten: [] });
ok(r.data?.wedstrijd?.status === 'bezig', 'wedstrijd 2 begonnen (wie begint gekozen)');
r = await org.rpc('stand_ongedaan', { p_toernooi: T });
ok(!r.error, 'wedstrijdtafel: bevestiging van wedstrijd 1 ongedaan');
a = await bord(tok1);
ok(a.data.weergave.huidig?.sleutel === `P:${naam1}:2` && a.data.wedstrijd?.id === w2.id && a.data.wedstrijd.status === 'bezig', 'wedstrijd 2 blijft op het bord (vervalt niet)');
u = await speelUit(tok1, 'a');
ok(u?.bevestigd && u.w.sleutel === `P:${naam1}:2`, 'wedstrijd 2 uitgespeeld en bevestigd');
a = await bord(tok1);
ok(a.data.weergave.huidig?.sleutel === `P:${naam1}:1` && a.data.wedstrijd?.status === 'uitgespeeld', 'daarna komt wedstrijd 1 terug, opnieuw te bevestigen');
ok((await api('/bevestigen', tok1, { wedstrijd: a.data.wedstrijd.id })).status === 200, 'wedstrijd 1 opnieuw bevestigd');
a = await bord(tok1);
ok(a.data.weergave.huidig?.sleutel === `P:${naam1}:3`, 'en dan wedstrijd 3');

console.log('Rest van poule 1: automatische eindstand');
for (let i = 3; i <= 6; i++) {
  u = await speelUit(tok1, i % 2 ? 'a' : 'b');
  if (!u?.bevestigd) { ok(false, `wedstrijd ${i} bevestigen: ${JSON.stringify(u?.b?.data)}`); break; }
}
h = await huidig(T); st = normaliseer(h.stand);
const ps = pouleStand(st.pools[p1]);
ok(ps.compleet && Object.keys(st.pools[p1].uitslagen).length === 6, 'alle 6 uitslagen in de stand');
if (ps.gelijk.length === 0) ok(st.pools[p1].ranking.length === 4 && st.pools[p1].rankingBron === 'auto' && JSON.stringify(st.pools[p1].ranking) === JSON.stringify(ps.volgorde), 'eindstand automatisch ingevuld: ' + st.pools[p1].ranking.length + ' plekken');
else ok(st.pools[p1].ranking.length === 0, 'onbesliste gelijke stand: de tafel tikt de eindstand aan');
a = await bord(tok1);
ok(a.data.weergave.soort === 'poules' && a.data.weergave.huidig === null && a.data.wedstrijd === null, 'bord 1: alles gespeeld, geen wedstrijd meer');

console.log('Handmatig wint: poule 2');
const s2 = pouleWedstrijden(st.pools[p2]);
for (let i = 1; i <= 5; i++) await speelUit(tok2, 'a');
h = await huidig(T); st = normaliseer(h.stand);
plaatsTikkenHandmatig(st, p2, st.pools[p2].players[3]);
await opslaan(T, h.versie, st, 'aangetikt');
u = await speelUit(tok2, 'a');
ok(u?.bevestigd, 'laatste wedstrijd van poule 2 bevestigd');
h = await huidig(T); st = normaliseer(h.stand);
ok(st.pools[p2].rankingBron === 'handmatig' && st.pools[p2].ranking.length === 1 && st.pools[p2].ranking[0] === st.pools[p2].players[3], 'handmatig aangetikte eindstand blijft staan');
ok(Object.keys(st.pools[p2].uitslagen).length === s2.length, '…maar de uitslagen staan er wel');

console.log('Fouten');
a = await api('/bevestigen', tok2, { wedstrijd: (await org.from('wedstrijden').select('id').eq('toernooi_id', T).eq('sleutel', `P:${naam1}:2`).eq('status', 'bevestigd').single()).data.id });
ok(a.status === 403, 'bord 2 kan een wedstrijd van bord 1 niet bevestigen');

console.log('Door naar de knock-out');
for (const p of [p1, p2]) for (const pid of [...st.pools[p].players]) if (!st.pools[p].ranking.includes(pid)) plaatsTikkenHandmatig(st, p, pid);
st.settings.wCount = 2; st.settings.lCount = 2;
st.settings.bestOfRonden = { 1: 1 };     // halve finales best of 1, de finale volgt bestOfFinal
ok(koGenerate(st, () => 0.3) === true || st.ko != null, 'knock-out te maken uit de eindstanden (winnaars- en verliezersronde)');
st.phase = 'knockout';
await opslaan(T, (await huidig(T)).versie, st, 'knock-out');
a = await bord(tok1);
ok(a.data.weergave.soort === 'wedstrijd' && a.data.wedstrijd?.format.start === 501, 'tablet 1 krijgt een knock-outwedstrijd (501)');
ok(a.data.wedstrijd?.format.legs === 1, 'best of per ronde: halve finale best of 1 (knock-out staat op ' + st.settings.bestOfKO + ')');

/** Knock-out op de tablet: beurten tot de winnaar (501: 180, 180, 141) en bevestigen. */
async function speelKo(token, { bevestig = true, beurtenMax = 99 } = {}) {
  const d = (await bord(token)).data;
  const w = d.weergave.wedstrijd, rij = d.wedstrijd;
  if (!w || !rij || rij.sleutel !== w.sleutel) return null;
  const s = { versie: rij.versie, begint: w.a.id, beurten: [] };
  const partij = (x) => ({ id: x.id, leden: x.leden.length ? x.leden : [x.id] });
  const inv = () => ({ format: w.format, a: partij(w.a), b: partij(w.b), begint: s.begint, legStarts: [], beurten: s.beurten });
  for (let i = 0; i < 60 && s.beurten.length < beurtenMax; i++) {
    const t = x01Toestand(inv());
    if (t.klaar || !t.aan) break;
    const rest = t.aan.rest[t.aan.deelnemer];
    const nb = t.aan.deelnemer !== w.a.id ? nieuweBeurt(t, 0, t.aan.uitMogelijk ? { dubbel: 0 } : {})
      : rest > 170 ? nieuweBeurt(t, 180) : nieuweBeurt(t, rest, { darts: 3, dubbel: 1 });
    s.beurten.push({ id: randomUUID(), ...nb });
  }
  const r = await api('/beurten', token, { wedstrijd: rij.id, versie: s.versie, begint: s.begint, legStarts: [], beurten: s.beurten });
  if (!bevestig) return { w, rij: r.data?.wedstrijd };
  if (r.data?.wedstrijd?.status !== 'uitgespeeld') throw new Error('niet uitgespeeld: ' + JSON.stringify(r.data).slice(0, 200));
  const b = await api('/bevestigen', token, { wedstrijd: rij.id });
  return { w, rij: r.data.wedstrijd, bevestigd: b.status === 200, b };
}

console.log('Knock-out: ongedaan aan de tafel terwijl de volgende wedstrijd al bezig is');
await bord(tok2);
const ko1 = await speelKo(tok1);
ok(ko1?.bevestigd, 'bord 1: eerste halve finale bevestigd (' + ko1?.w.sleutel + ')');
a = await bord(tok1);
const ko2 = a.data.weergave.wedstrijd;
ok(ko2 && ko2.sleutel !== ko1.w.sleutel, 'bord 1: volgende wedstrijd ' + ko2?.sleutel);
const half = await speelKo(tok1, { bevestig: false, beurtenMax: 3 });
ok(half?.rij?.status === 'bezig' && half.rij.beurten.length === 3, 'die wedstrijd is begonnen (3 beurten)');
r = await org.rpc('stand_ongedaan', { p_toernooi: T });
ok(!r.error && r.data.ok, 'wedstrijdtafel: bevestiging van ' + ko1.w.sleutel + ' ongedaan');
a = await bord(tok1);
ok(a.data.weergave.wedstrijd?.sleutel === ko2.sleutel && a.data.wedstrijd?.id === half.rij.id && a.data.wedstrijd.status === 'bezig' && a.data.wedstrijd.beurten.length === 3,
  'de lopende wedstrijd blijft op bord 1, met zijn beurten');
h = await huidig(T); st = normaliseer(h.stand);
const kb = (n) => st.ko.boards.find((b) => b.n === n).matchId;
ok(kb(1) === ko2.sleutel, 'ook in de stand van de tafel staat hij op bord 1');
ok(!st.ko.m[ko1.w.sleutel]?.winner && kb(2) !== ko1.w.sleutel, 'de ongedane wedstrijd wacht (geen winnaar, bord 2 is bezet)');
const stappen = (await org.from('toernooi_stappen').select('label').eq('toernooi_id', T).eq('ongedaan', false).order('id', { ascending: false }).limit(1)).data;
ok(stappen[0]?.label === 'knock-out', 'geen extra stap in het logboek: ' + stappen[0]?.label);
const ko2af = await speelKo(tok1);
ok(ko2af?.bevestigd, 'de lopende wedstrijd uitgespeeld en bevestigd');
a = await bord(tok1);
ok(a.data.weergave.wedstrijd?.sleutel === ko1.w.sleutel && a.data.wedstrijd?.status === 'uitgespeeld', 'daarna komt de ongedane wedstrijd terug op bord 1, opnieuw te bevestigen');
ok((await api('/bevestigen', tok1, { wedstrijd: a.data.wedstrijd.id })).status === 200, 'opnieuw bevestigd');
h = await huidig(T); st = normaliseer(h.stand);
ok(st.ko.m[ko1.w.sleutel]?.winner && st.ko.m[ko2.sleutel]?.winner, 'beide uitslagen in de stand');

console.log('Opruimen');
const d = await org.rpc('toernooi_verwijderen', { p_toernooi: T });
if (d.error) await org.from('toernooien').delete().eq('id', T);
ok((await org.from('toernooien').select('id').eq('id', T)).data.length === 0, 'testtoernooi verwijderd');

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
