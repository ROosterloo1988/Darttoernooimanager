// v2 fase 6: offline en synchronisatie via de echte API.
// Dubbel verzenden (dezelfde lijst twee keer, ook tegelijk) geeft geen dubbele beurten, bevestigen twee keer is één
// uitslag, de status van de tablet wordt opgeschoond, en een uitslag van de wedstrijdtafel terwijl de tablet offline
// was wint: beurten → "vervallen", bevestigen → duidelijke fout, de stand blijft die van de tafel.
// Gebruik: npx supabase db reset && (cd apps/web && npx next start -p 3000) && node tests/offline-api.test.mjs
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve, koSetWinner } from '../packages/dartlogica/src/index.ts';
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


console.log('Toernooi in de knock-out');
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Synctest', datum: '2027-07-01', borden: 2, modus: 'tablet', status: 'inschrijving', formats: { ko: { start: 301 } },
}).select('id').single();
const T = r.data.id;
for (const n of ['Ali', 'Bo', 'Cas', 'Dex', 'Eva', 'Fem', 'Gus', 'Hil']) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: n + ' Sync', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tok1 = await koppelTablet(T, 1), tok2 = await koppelTablet(T, 2);
await startenMetKnockout(T);
const aantalBeurten = async (id) => (await beheer.from('beurten').select('id').eq('wedstrijd_id', id)).data.length;

console.log('Status van de tablet');
let a = await api('', tok1, { status: { online: false, wachtrij: 3.7, bevestigen: true, stand: 'x'.repeat(500), sync: '2027-07-01T12:00:00Z', wedstrijd: 'geen-uuid', rommel: { diep: 1 } } });
ok(a.status === 200, 'bord ophalen met status');
let ap = (await beheer.from('bord_apparaten').select('status').eq('toernooi_id', T).eq('bord', 1).is('ontkoppeld_op', null).single()).data.status;
ok(ap.wachtrij === 4 && ap.bevestigen === true && ap.online === false, 'wachtrij (afgerond), bevestigen en online bewaard');
ok(ap.stand.length === 80 && !('rommel' in ap) && !('wedstrijd' in ap), 'lange tekst ingekort, onbekende en ongeldige velden weg');
ok(ap.sync === '2027-07-01T12:00:00.000Z', 'laatste sync als tijdstip');
a = await api('', tok1, { status: [1, 2, 3] });
ap = (await beheer.from('bord_apparaten').select('status').eq('toernooi_id', T).eq('bord', 1).is('ontkoppeld_op', null).single()).data.status;
ok(a.status === 200 && ap.wachtrij === 4, 'een lijst als status wordt genegeerd (vorige status blijft)');

console.log('Dubbel verzenden');
a = await bord(tok1);
const w = a.data.weergave.wedstrijd, rij = a.data.wedstrijd;
const tab = tablet(tok1, rij, w);
tab.s.begint = w.a.id;
tab.gooi(180); tab.gooi(60); tab.gooi(100);
const r1 = await tab.stuur();
const versie = tab.s.versie;
// zelfde lijst nog eens (antwoord kwam niet aan) en twee keer tegelijk
const r2 = await api('/beurten', tok1, { wedstrijd: rij.id, versie, begint: tab.s.begint, legStarts: [], beurten: tab.s.beurten });
const [r3, r4] = await Promise.all([1, 2].map(() => api('/beurten', tok1, { wedstrijd: rij.id, versie, begint: tab.s.begint, legStarts: [], beurten: tab.s.beurten })));
ok([r1, r2, r3, r4].every((x) => x.status === 200 && x.data.ok), 'vier keer dezelfde lijst: steeds ok');
ok(await aantalBeurten(rij.id) === 3, 'precies 3 beurten op de server');
ok(r4.data.wedstrijd.versie === versie, 'beurten veranderen de versie niet');

console.log('Bevestigen, ook twee keer');
tab.legVoor(w.a.id); tab.legVoor(w.a.id);
ok(tab.toestand().klaar, 'wedstrijd uitgespeeld');
await tab.stuur();
const [b1, b2] = await Promise.all([1, 2].map(() => api('/bevestigen', tok1, { wedstrijd: rij.id })));
ok(b1.status === 200 && b2.status === 200, 'twee keer tegelijk bevestigen: beide ok');
const b3 = await api('/bevestigen', tok1, { wedstrijd: rij.id });
ok(b3.status === 200, 'nog eens bevestigen (antwoord kwam niet aan): ok');
const stappen = (await org.from('toernooi_stappen').select('label').eq('toernooi_id', T).like('label', 'Bord 1 (tablet)%')).data;
ok(stappen.length === 1, 'één uitslag in het verloop: ' + stappen.map((x) => x.label).join(' | '));
let st = normaliseer((await org.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data.stand);
ok(koResolve(st).map[w.sleutel].winner === w.a.id, 'winnaar in de knock-out');

console.log('Conflict: de tafel voert de uitslag in terwijl de tablet offline is');
a = await bord(tok2);
const w2 = a.data.weergave.wedstrijd, rij2 = a.data.wedstrijd;
const tab2 = tablet(tok2, rij2, w2);
tab2.s.begint = w2.a.id;
tab2.gooi(180);
await tab2.stuur();
tab2.gooi(0);
tab2.gooi(121, { darts: 3, dubbel: 1 });
// tablet gaat offline en speelt de wedstrijd uit; intussen voert de tafel b als winnaar in
tab2.legVoor(w2.a.id);
let s = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
st = normaliseer(s.stand);
ok(koSetWinner(st, w2.sleutel, w2.b.id) === true, 'tafel: ' + w2.b.naam + ' wint');
await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'tafel' });
// weer online: eerst de beurten (de tablet heeft het bord nog niet opgehaald)
a = await tab2.stuur();
ok(a.status === 200 && a.data.ok === false && a.data.reden === 'vervallen', 'beurten: "vervallen" (de tafel heeft hem afgehandeld) ' + JSON.stringify({ s: a.status, ok: a.data?.ok, r: a.data?.reden, f: a.data?.fout }));
ok(await aantalBeurten(rij2.id) === 1, 'de offline beurten zijn niet opgeslagen');
a = await api('/bevestigen', tok2, { wedstrijd: rij2.id });
ok(a.status === 409 && /afgehandeld/.test(a.data.fout), 'bevestigen: ' + a.data?.fout);
st = normaliseer((await org.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data.stand);
ok(koResolve(st).map[w2.sleutel].winner === w2.b.id, 'de uitslag van de tafel blijft staan');
a = await bord(tok2);
ok(a.data.wedstrijd?.id !== rij2.id, 'het bord heeft een andere (of geen) wedstrijd');

console.log('Conflict bij bevestigen: andere winnaar al in de stand');
a = await bord(tok1);
const w3 = a.data.weergave.wedstrijd, rij3 = a.data.wedstrijd;
if (!w3 || !rij3) ok(false, 'bord 1 heeft een volgende wedstrijd');
else {
  const tab3 = tablet(tok1, rij3, w3);
  tab3.s.begint = w3.a.id;
  tab3.legVoor(w3.a.id); tab3.legVoor(w3.a.id);
  await tab3.stuur();
  s = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
  st = normaliseer(s.stand);
  koSetWinner(st, w3.sleutel, w3.b.id);
  await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'tafel 2' });
  a = await api('/bevestigen', tok1, { wedstrijd: rij3.id });
  ok(a.status === 409, 'bevestigen geweigerd: ' + a.data?.fout);
  st = normaliseer((await org.from('toernooi_stand').select('stand').eq('toernooi_id', T).single()).data.stand);
  ok(koResolve(st).map[w3.sleutel].winner === w3.b.id, 'niet stil overschreven: winnaar van de tafel blijft');
}

await org.from('toernooien').delete().eq('id', T);
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
