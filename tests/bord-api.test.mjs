// v2 fase 3: bordtablets via de echte API (/api/bord/*) en de beheerfuncties in de database.
// Koppelen met een code, eigen bord ophalen, wedstrijd klaarzetten, vreemd bord geweigerd, handmatig,
// verhangen, ontkoppelen en (koppels) de tellerkeuze.
// Gebruik: npx supabase db reset && (cd apps/web && npx next start -p 3000) && node tests/bord-api.test.mjs
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koSetWinner } from '../packages/dartlogica/src/index.ts';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const APP = process.env.APP_URL || 'http://localhost:3000';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
async function login(email) {
  const c = createClient(URL, KEY, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: 'darts123' });
  if (error) throw new Error(email + ': ' + error.message);
  return c;
}
async function api(pad, token, body = {}) {
  const r = await fetch(APP + '/api/bord' + pad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), 'X-Forwarded-For': '10.9.' + Math.floor(Math.random() * 250) + '.1' },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const bord = (token) => api('', token, { status: { online: true } });

const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const { data: { user } } = await org.auth.getUser();

/** Toernooi met deelnemers starten en meteen de knock-out maken (2 poules van 4, 2 door per poule). */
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
  return opslaan(T, s.versie, st);
}
async function opslaan(T, versie, st) {
  const r = await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: versie, p_stand: st, p_label: 'test' });
  if (r.error || !r.data.ok) throw new Error('opslaan: ' + (r.error?.message ?? JSON.stringify(r.data)));
  return { st, versie: r.data.versie ?? versie + 1 };
}
const huidig = async (T) => (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;

console.log('Toernooi met tablets (enkel)');
let r = await org.from('toernooien').insert({ eigenaar_id: user.id, naam: 'Tablettest', datum: '2027-02-01', borden: 2, modus: 'tablet', status: 'inschrijving' }).select('id').single();
ok(!r.error, 'toernooi in modus "Tablet per bord"');
const T = r.data.id;
for (const n of ['Ada', 'Bas', 'Cas', 'Dick', 'Eef', 'Fien', 'Gert', 'Hein']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Tablet', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}

console.log('Koppelcodes');
r = await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 1 });
ok(!r.error && /^[0-9]{6}$/.test(r.data.code), 'koppelcode voor bord 1: 6 cijfers');
const code1 = r.data.code;
r = await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 3 });
ok(r.error?.message.includes('bestaat niet'), 'bord 3 bestaat niet (2 borden)');
r = await anon.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 1 });
ok(!!r.error, 'zonder login geen koppelcode');
const code2 = (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 2 })).data.code;

console.log('Koppelen');
let a = await api('/koppelen', null, { code: '000000' === code1 ? '000001' : '000000' });
ok(a.status === 400 && a.data.fout.includes('klopt niet'), 'verkeerde code geweigerd');
a = await api('/koppelen', null, { code: code1, naam: 'Tablet één' });
ok(a.status === 200 && a.data.token && a.data.bord === 1, 'tablet 1 gekoppeld aan bord 1');
const tok1 = a.data.token;
a = await api('/koppelen', null, { code: code1 });
ok(a.status === 400, 'een code werkt maar één keer');
const tok2 = (await api('/koppelen', null, { code: code2, naam: 'Tablet twee' })).data.token;
ok(!!tok2, 'tablet 2 gekoppeld aan bord 2');
const apparaten = (await org.from('bord_apparaten').select('id, bord, naam, token_hash').eq('toernooi_id', T).is('ontkoppeld_op', null).order('bord')).data;
ok(apparaten.length === 2 && apparaten[0].naam === 'Tablet één', 'organisator ziet beide tablets');
ok(!apparaten.some((x) => x.token_hash === tok1), 'alleen de hash van het token staat in de database');

console.log('Bord ophalen');
a = await bord(null);
ok(a.status === 401, 'zonder token: 401');
a = await bord('x'.repeat(43));
ok(a.status === 401 && a.data.ontkoppeld, 'onbekend token: 401');
a = await bord(tok1);
ok(a.status === 200 && a.data.apparaat.bord === 1 && a.data.weergave.soort === 'voor-start' && a.data.bordModus === 'tablet', 'voor de start: wachtscherm');
const ruw = await anon.rpc('bord_api_ophalen', { p_token_hash: '0'.repeat(64) });
ok(!!ruw.error, 'de tablet-functies zijn niet direct aan te roepen');
const ruw2 = await org.rpc('bord_api_klaarzetten', { p_token_hash: '0'.repeat(64), p_sleutel: 'W:0:0', p_a: 'a', p_b: 'b', p_format: {}, p_teller: null });
ok(!!ruw2.error, '…ook niet ingelogd');

console.log('Knock-out: wedstrijd automatisch op het bord');
let { st, versie } = await startenMetKnockout(T);
a = await bord(tok1);
ok(a.data.weergave.soort === 'wedstrijd', 'tablet 1 toont een wedstrijd');
const w1 = a.data.weergave.wedstrijd;
ok(st.ko.boards[0].matchId === w1.sleutel, 'het is de wedstrijd die de stand op bord 1 zet');
ok(w1.format.start === 501 && w1.format.legs === 3 && w1.format.uit === 'double', 'format: 501, best of 3, double out');
ok(a.data.wedstrijd?.sleutel === w1.sleutel && a.data.wedstrijd.status === 'klaar', 'wedstrijd klaargezet in de database');
ok(w1.teller && ![w1.a.id, w1.b.id].includes(w1.teller.id), 'teller is een andere speler');
const w2 = (await bord(tok2)).data;
ok(w2.weergave.soort === 'wedstrijd' && w2.weergave.wedstrijd.sleutel !== w1.sleutel, 'tablet 2 heeft zijn eigen wedstrijd');
let rijen = (await org.from('wedstrijden').select('sleutel, bord, status').eq('toernooi_id', T).neq('status', 'geannuleerd')).data;
ok(rijen.length === 2, 'organisator ziet 2 klaargezette wedstrijden');
const zelfde = (await bord(tok1)).data;
ok(zelfde.wedstrijd.id === a.data.wedstrijd.id && zelfde.wedstrijd.versie === a.data.wedstrijd.versie, 'opnieuw ophalen maakt niets dubbel');

console.log('Alleen het eigen bord');
a = await api('/teller', tok1, { wedstrijd: w2.wedstrijd.id, persoon: null });
ok(a.status === 403 && a.data.fout.includes('niet bij dit bord'), 'tablet 1 kan bord 2 niet bewerken (403)');

console.log('Uitslag aan de wedstrijdtafel → volgende wedstrijd');
let h = await huidig(T);
st = normaliseer(h.stand);
koSetWinner(st, w1.sleutel, w1.a.id);
({ versie } = await opslaan(T, h.versie, st));
a = await bord(tok1);
const volgend = a.data.weergave.soort === 'wedstrijd' ? a.data.weergave.wedstrijd.sleutel : null;
ok(volgend !== w1.sleutel, 'tablet 1 krijgt de volgende wedstrijd (of wacht)');
const oud = (await org.from('wedstrijden').select('status').eq('toernooi_id', T).eq('sleutel', w1.sleutel)).data;
ok(oud.length === 1 && oud[0].status === 'geannuleerd', 'handmatig gespeelde wedstrijd vervalt (geen tabletuitslag)');

console.log('Bord handmatig');
r = await org.rpc('bord_modus_zetten', { p_toernooi: T, p_bord: 1, p_modus: 'handmatig' });
ok(!r.error, 'bord 1 op handmatig');
a = await bord(tok1);
ok(a.data.bordModus === 'handmatig' && a.data.wedstrijd === null, 'tablet 1 toont "handmatig", geen tabletwedstrijd');
rijen = (await org.from('wedstrijden').select('status').eq('toernooi_id', T).eq('bord', 1).eq('status', 'klaar')).data;
ok(rijen.length === 0, 'openstaande tabletwedstrijd van bord 1 vervallen');
await org.rpc('bord_modus_zetten', { p_toernooi: T, p_bord: 1, p_modus: 'tablet' });
a = await bord(tok1);
ok(a.data.bordModus === 'tablet', 'en weer terug naar tablet');

console.log('Verhangen en ontkoppelen');
r = await org.rpc('apparaat_verhangen', { p_apparaat: apparaten[0].id, p_bord: 2 });
ok(!r.error, 'tablet 1 naar bord 2');
ok((await bord(tok1)).data.apparaat.bord === 2 && (await bord(tok2)).data.apparaat.bord === 1, 'de tablets zijn van bord gewisseld');
r = await org.rpc('apparaat_ontkoppelen', { p_apparaat: apparaten[1].id });
ok(!r.error, 'tablet 2 ontkoppeld');
a = await bord(tok2);
ok(a.status === 401 && a.data.ontkoppeld, 'tablet 2 merkt dat hij ontkoppeld is');
a = await api('/ontkoppelen', tok1);
ok(a.status === 200 && (await bord(tok1)).status === 401, 'tablet ontkoppelt zichzelf');
const code3 = (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 1 })).data.code;
const tok3 = (await api('/koppelen', null, { code: code3 })).data.token;
const code4 = (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: 1 })).data.code;
const tok4 = (await api('/koppelen', null, { code: code4 })).data.token;
ok((await bord(tok3)).status === 401 && (await bord(tok4)).status === 200, 'nieuwe tablet op een bezet bord vervangt de oude');

console.log('Koppels: welke speler telt');
r = await org.from('toernooien').insert({ eigenaar_id: user.id, naam: 'Tablet koppels', datum: '2027-02-02', borden: 1, modus: 'tablet', type: 'koppels', status: 'inschrijving' }).select('id').single();
const K = r.data.id;
for (const [x, y] of [['Aa', 'Ab'], ['Ba', 'Bb'], ['Ca', 'Cb'], ['Da', 'Db'], ['Ea', 'Eb'], ['Fa', 'Fb'], ['Ga', 'Gb'], ['Ha', 'Hb']]) {
  await org.rpc('koppel_toevoegen', { p_toernooi: K, p_naam1: x + ' Kop', p_naam2: y + ' Kop', p_team: null, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tk = (await api('/koppelen', null, { code: (await org.rpc('koppelcode_maken', { p_toernooi: K, p_bord: 1 })).data.code })).data.token;
await startenMetKnockout(K);
a = await bord(tk);
const wk = a.data.weergave.wedstrijd;
ok(a.data.weergave.soort === 'wedstrijd' && wk.a.leden.length === 2 && wk.b.leden.length === 2, 'koppelwedstrijd met de spelers van beide koppels');
ok(wk.teller && wk.teller.leden.length === 2 && wk.teller.leden.every((id) => a.data.personen[id]), 'tellend koppel met namen van beide spelers');
const sp = (await org.from('wedstrijd_spelers').select('persoon_id').eq('wedstrijd_id', a.data.wedstrijd.id)).data;
ok(sp.length === 4, 'wedstrijd_spelers: 4 spelers vastgelegd');
r = await api('/teller', tk, { wedstrijd: a.data.wedstrijd.id, persoon: wk.a.leden[0] });
ok(r.status === 400 && r.data.fout.includes('tellende koppel'), 'speler van een spelend koppel kan niet tellen');
r = await api('/teller', tk, { wedstrijd: a.data.wedstrijd.id, persoon: wk.teller.leden[1] });
ok(r.status === 200 && r.data.wedstrijd.teller_persoon === wk.teller.leden[1], 'tweede speler van het tellende koppel telt');
a = await bord(tk);
ok(a.data.wedstrijd.teller_persoon === wk.teller.leden[1], 'keuze blijft bewaard');

console.log('Bestaande (handmatige) toernooien');
const borden = (await org.from('toernooi_borden').select('nummer').eq('toernooi_id', '10000000-0000-4000-a000-000000000004')).data;
ok(borden.length === 0, 'geen borden of tablets bij bestaande toernooien');

console.log('Opruimen');
for (const id of [T, K]) {
  const d = await org.rpc('toernooi_verwijderen', { p_toernooi: id });
  if (d.error) await org.from('toernooien').delete().eq('id', id);
}
ok((await org.from('toernooien').select('id').in('id', [T, K])).data.length === 0, 'testtoernooien verwijderd');

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
