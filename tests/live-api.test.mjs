// v2 fase 8: live meekijken via de echte API en realtime.
// live_ophalen geeft niets zolang live uit staat; alleen de organisator zet het aan; een nieuwe code maakt de oude
// link ongeldig; kijkers (anoniem) krijgen per bord een klein, gebundeld bericht en bij statuswijzigingen een seintje;
// live_wedstrijd geeft alleen wedstrijden van dit toernooi; live_sturen alleen voor de server.
// Gebruik: npx supabase db reset && (cd apps/web && npx next start -p 3000) && node tests/live-api.test.mjs
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate } from '../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt } from '../packages/dartlogica/src/x01.ts';
import { bordenUit, liveToestand } from '../packages/dartlogica/src/live.ts';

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

const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
async function luister(kanaal) {
  const c = createClient(URL, KEY, opts);
  const berichten = [];
  const k = c.channel(kanaal)
    .on('broadcast', { event: 'bord' }, (b) => berichten.push({ e: 'bord', p: b.payload, t: Date.now() }))
    .on('broadcast', { event: 'wijziging' }, (b) => berichten.push({ e: 'wijziging', p: b.payload, t: Date.now() }));
  const st = await new Promise((res) => { k.subscribe((s) => { if (s !== 'CLOSED') res(s); }); setTimeout(() => res('TIMEOUT'), 8000); });
  return { berichten, st, weg: () => c.removeChannel(k) };
}

console.log('Toernooi in de knock-out, live nog uit');
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Livetest', datum: '2027-09-01', borden: 2, modus: 'tablet', status: 'inschrijving', formats: { ko: { start: 501 } },
}).select('id, schermcode').single();
const T = r.data.id, SCHERM = r.data.schermcode;
for (const n of ['Ada', 'Bas', 'Cor', 'Dop', 'Eli', 'Fik', 'Gon', 'Hub']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Live', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tok1 = await koppelTablet(T, 1);
await startenMetKnockout(T);
const anon = createClient(URL, KEY, opts);
let a = await bord(tok1);   // de tablet vraagt zijn wedstrijd op: nu staat die op bord 1
const w = a.data.weergave.wedstrijd, rij = a.data.wedstrijd;
const A = w.a.id, B = w.b.id;
let t0 = (await beheer.from('toernooien').select('live_openbaar, livecode').eq('id', T).single()).data;
ok(t0.live_openbaar === false && t0.livecode === null, 'standaard: live uit, geen code');
ok((await anon.rpc('live_ophalen', { p_code: 'ABCDEF' })).data === null, 'onbekende code: niets');

console.log('Aanzetten');
const ander = await login('bullseye@demo.nl');
ok(!!(await ander.rpc('live_zetten', { p_toernooi: T, p_aan: true })).error, 'andere organisator mag het niet');
ok(!!(await anon.rpc('live_zetten', { p_toernooi: T, p_aan: true })).error, 'anoniem mag het niet');
r = await org.rpc('live_zetten', { p_toernooi: T, p_aan: true });
const CODE = r.data;
ok(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(CODE), 'organisator zet het aan: code ' + CODE);
let d = (await anon.rpc('live_ophalen', { p_code: CODE.toLowerCase() })).data;
ok(d && d.naam === 'Livetest' && d.stand.phase === 'knockout', 'anoniem leest het toernooi (code hoofdletterongevoelig)');
ok(Array.isArray(d.borden) && d.borden.length === 1 && d.borden[0].bord === 1, 'één bord met een tablet en een wedstrijd');
ok(!JSON.stringify(d).includes('token') && !JSON.stringify(d).includes('kanaal') && !('email' in d), 'geen tokens, kanalen of e-mail');
const sch = (await anon.rpc('scherm_ophalen', { p_code: SCHERM })).data;
ok(sch.livecode === CODE && sch.borden.length === 1, 'publieksscherm: borden en livecode');
ok(!!(await org.rpc('live_zetten', { p_toernooi: T, p_aan: true })).data && (await org.rpc('live_zetten', { p_toernooi: T, p_aan: true })).data === CODE, 'opnieuw aanzetten: zelfde code');

console.log('Realtime: kijker en publieksscherm');
const kijker = await luister('live:' + CODE);
const scherm = await luister('scherm:' + SCHERM);
ok(kijker.st === 'SUBSCRIBED' && scherm.st === 'SUBSCRIBED', 'kijker en scherm verbonden');
await wacht(500);   // na SUBSCRIBED duurt het even voor berichten uit de database aankomen
const tab = tablet(tok1, rij, w);
tab.s.begint = A;
await tab.stuur();
await wacht(800);
let b1 = kijker.berichten.filter((x) => x.e === 'bord');
ok(b1.length === 1 && b1[0].p.id === rij.id && b1[0].p.begonnen && b1[0].p.aan === A, 'bericht "bord" na wie begint (A gooit)');
ok(JSON.stringify(b1[0].p).length < 1200, 'bericht is klein (' + JSON.stringify(b1[0].p).length + ' bytes)');
ok(scherm.berichten.some((x) => x.e === 'bord'), 'publieksscherm krijgt het ook');

// 8 beurten snel na elkaar (elke beurt apart opgeslagen, zoals de tablet doet)
const voor = kijker.berichten.length;
const begin = Date.now();
for (const s of [100, 60, 140, 45, 180, 26, 41, 85]) { tab.gooi(s); await tab.stuur(); }
const duur = Date.now() - begin;
await wacht(1600);
const reeks = kijker.berichten.slice(voor).filter((x) => x.e === 'bord');
const toegestaan = Math.ceil(duur / 1000) + 2;
ok(reeks.length >= 1 && reeks.length <= toegestaan, `8 beurten in ${duur} ms → ${reeks.length} berichten (gebundeld, hooguit ${toegestaan})`);
const laatste = reeks[reeks.length - 1].p;
ok(laatste.rest[A] === 501 - 100 - 140 - 180 - 41 && laatste.rest[B] === 501 - 60 - 45 - 26 - 85, 'laatste bericht = laatste stand (rest ' + laatste.rest[A] + ' / ' + laatste.rest[B] + ')');
ok(laatste.laatste.score === 85 && laatste.laatste.deelnemer === B && laatste.aan === A, 'laatste beurt 85 van B; A is aan de beurt');
ok(Math.abs(laatste.gem[A] - tab.toestand().stats[A].gemiddelde) < 0.01 && laatste.n180[A] === 1, 'gemiddelde en 180 zoals op de tablet');

console.log('Ophalen na de beurten');
d = (await anon.rpc('live_ophalen', { p_code: CODE })).data;
const lb = bordenUit(d.borden)[0];
ok(lb.rest[A] === laatste.rest[A] && lb.rest[B] === laatste.rest[B], 'live_ophalen geeft dezelfde stand als het bericht');
const det = (await anon.rpc('live_wedstrijd', { p_code: CODE, p_wedstrijd: rij.id })).data;
ok(det.beurten.length === 9 - 1 && !('id' in det.beurten[0]), 'detail: 8 beurten, zonder ids');
ok(liveToestand(det).stats[A].n180 === 1, 'detail: toestand te berekenen');
ok((await anon.rpc('live_wedstrijd', { p_code: 'ABCDEF', p_wedstrijd: rij.id })).data === null, 'detail met verkeerde code: niets');

console.log('Statuswijziging → seintje');
ok(kijker.berichten.some((x) => x.e === 'wijziging' && x.p.soort === 'borden' && x.p.bord === 1), 'wedstrijd begonnen (klaar → bezig): seintje "borden" voor bord 1');
ok(scherm.berichten.some((x) => x.e === 'wijziging'), 'publieksscherm krijgt dat seintje ook');
const v2 = kijker.berichten.length;
tab.gooi(40, { darts: 1, dubbel: 1 });   // A gooit 40 uit
await tab.stuur();
await wacht(1500);
const na = kijker.berichten.slice(v2).filter((x) => x.e === 'bord');
ok(na.length === 1 && na[0].p.legs[A] === 1 && na[0].p.leg === 2 && na[0].p.laatste.uit, 'leg uit: bericht met legs 1–0, leg 2, "uit"');

console.log('Beveiliging');
ok(!!(await org.rpc('live_sturen', { p_toernooi: T, p_bericht: { id: 'x' } })).error, 'live_sturen niet voor de organisator');
ok(!!(await anon.rpc('live_sturen', { p_toernooi: T, p_bericht: { id: 'x' } })).error, 'live_sturen niet voor anoniem');
ok(!!(await beheer.rpc('live_sturen', { p_toernooi: T, p_bericht: { x: 'a'.repeat(5000) } })).error, 'te groot bericht geweigerd');
ok(!!(await anon.rpc('_live_borden', { p_toernooi: T })).error && !!(await org.rpc('_live_seintje', { p_toernooi: T, p_event: 'bord', p_bericht: {} })).error, 'hulpfuncties niet aan te roepen');

console.log('Nieuwe code en uitzetten');
const v3 = kijker.berichten.length;
const NIEUW = (await org.rpc('live_zetten', { p_toernooi: T, p_aan: true, p_nieuw: true })).data;
await wacht(800);
ok(NIEUW !== CODE && (await anon.rpc('live_ophalen', { p_code: CODE })).data === null, 'nieuwe code: oude link werkt niet meer');
ok(kijker.berichten.slice(v3).some((x) => x.e === 'wijziging' && x.p.soort === 'code'), 'open livepagina krijgt seintje "code"');
ok((await anon.rpc('live_ophalen', { p_code: NIEUW })).data?.naam === 'Livetest', 'nieuwe code werkt');
await org.rpc('live_zetten', { p_toernooi: T, p_aan: false });
ok((await anon.rpc('live_ophalen', { p_code: NIEUW })).data === null, 'uit: niets meer te zien');
ok((await anon.rpc('scherm_ophalen', { p_code: SCHERM })).data.livecode === null, 'uit: geen QR-code op het publieksscherm');
const v4 = kijker.berichten.length;
tab.gooi(60); await tab.stuur(); await wacht(1500);
ok(kijker.berichten.length === v4, 'uit: geen berichten meer op het oude kanaal');

await kijker.weg(); await scherm.weg();
await org.from('toernooien').delete().eq('id', T);
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
