// v2 fase 8: belastingtest voor live meekijken (gesimuleerd).
// 16 borden met een tablet die snel achter elkaar beurten opslaat, en 300 kijkers op live:<code> (elk een eigen
// realtime-verbinding, zoals 300 telefoons). Gemeten:
//  - berichten per bord per seconde bij een kijker (gebundeld: ~1 per seconde),
//  - vertraging van tablet-opslag tot kijker (p50/p95/max),
//  - of alle kijkers aan het eind dezelfde, juiste stand hebben,
//  - hoe vaak kijkers een seintje "wijziging" krijgen (dan halen ze opnieuw op; per beurt mag dat niet),
//  - responstijd van de tablet-API onder deze belasting.
// Vereist: lokale Supabase (db reset) en de app op http://localhost:3000. Realtime heeft standaard lage limieten
// (200 gebruikers, 100 berichten/s); zie docs/v2/fase8.md voor het verhogen (TENANT_MAX_*).
// Gebruik: KIJKERS=300 BORDEN=16 DUUR=30 node tests/live-belasting.mjs
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate } from '../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt } from '../packages/dartlogica/src/x01.ts';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const APP = process.env.APP_URL || 'http://localhost:3000';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const KIJKERS = Number(process.env.KIJKERS || 300);
const BORDEN = Number(process.env.BORDEN || 16);
const DUUR = Number(process.env.DUUR || 30) * 1000;
const TEMPO = Number(process.env.TEMPO || 400);         // ms tussen twee beurten per tablet (echt: ~10 s)
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };

async function api(pad, token, body = {}) {
  const r = await fetch(APP + '/api/bord' + pad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), 'X-Forwarded-For': '10.9.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}

const org = createClient(URL, KEY, opts);
{ const { error } = await org.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' }); if (error) throw error; }
const { data: { user } } = await org.auth.getUser();

console.log(`Voorbereiding: ${BORDEN * 4} spelers (genoeg tellers), ${BORDEN} borden met een tablet`);
let r = await org.from('toernooien').insert({
  eigenaar_id: user.id, naam: 'Belastingtest live', datum: '2027-11-06', borden: BORDEN, modus: 'tablet', status: 'inschrijving',
  formats: { ko: { start: 501, legs: 99 } },
}).select('id').single();
const T = r.data.id;
for (let i = 0; i < BORDEN * 4; i++) {
  await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: 'Speler ' + (i + 1), p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
}
const tokens = [];
for (let n = 1; n <= BORDEN; n++) {
  const code = (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: n })).data.code;
  tokens.push((await api('/koppelen', null, { code })).data.token);
}
{
  let s = (await org.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
  const st0 = await org.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
  if (st0.error) throw new Error(st0.error.message);
  s = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
  const st = normaliseer(s.stand);
  poulesLoten(st, Array(BORDEN).fill(4), () => 0.42);
  st.phase = 'poolplay';
  for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
  st.settings.wCount = 2; st.settings.lCount = 0;   // 2·BORDEN spelers in de winnaarsronde: BORDEN wedstrijden
  koGenerate(st, () => 0.3);
  st.phase = 'knockout';
  const o = await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'belastingtest' });
  if (o.error || !o.data.ok) throw new Error('opslaan mislukt');
}
const CODE = (await org.rpc('live_zetten', { p_toernooi: T, p_aan: true })).data;

const tablets = [];
for (const tok of tokens) {
  const a = await api('', tok, { status: { online: true } });
  const w = a.data?.weergave?.wedstrijd, rij = a.data?.wedstrijd;
  if (!w || !rij) continue;
  const partij = (d) => ({ id: d.id, leden: d.leden.length ? d.leden : [d.id] });
  const s = { versie: rij.versie, begint: w.a.id, legStarts: [], beurten: [] };
  tablets.push({ tok, w, id: rij.id, s, inv: () => ({ format: w.format, a: partij(w.a), b: partij(w.b), begint: s.begint, legStarts: s.legStarts, beurten: s.beurten }), tijden: [], fout: 0 });
}
ok(tablets.length === BORDEN, `${tablets.length} borden met een wedstrijd`);

console.log(`${KIJKERS} kijkers verbinden met live:${CODE}`);
const kijkers = [];
const t0 = Date.now();
for (let i = 0; i < KIJKERS; i++) {
  const c = createClient(URL, KEY, { ...opts, realtime: { params: { eventsPerSecond: -1 } } });
  const k = { c, status: 'nieuw', laatste: new Map(), aantal: 0, wijziging: 0, vertraging: [], perSeconde: new Map() };
  k.kanaal = c.channel('live:' + CODE)
    .on('broadcast', { event: 'bord' }, ({ payload }) => {
      const nu = Date.now();
      k.aantal++;
      const oud = k.laatste.get(payload.id);
      if (!oud || oud.t <= payload.t) k.laatste.set(payload.id, payload);
      k.vertraging.push(nu - payload.t);
      const sec = payload.id + ':' + Math.floor(nu / 1000);
      k.perSeconde.set(sec, (k.perSeconde.get(sec) ?? 0) + 1);
    })
    .on('broadcast', { event: 'wijziging' }, () => { k.wijziging++; })
    .subscribe((st) => { k.status = st; });
  kijkers.push(k);
  if (i % 10 === 9) await wacht(150);     // ±65 verbindingen per seconde (onder max_joins_per_second)
}
for (let i = 0; i < 100 && kijkers.some((k) => k.status !== 'SUBSCRIBED'); i++) await wacht(200);
const verbonden = kijkers.filter((k) => k.status === 'SUBSCRIBED').length;
ok(verbonden === KIJKERS, `${verbonden}/${KIJKERS} kijkers verbonden in ${((Date.now() - t0) / 1000).toFixed(1)} s` +
  (verbonden < KIJKERS ? ' (status: ' + [...new Set(kijkers.map((k) => k.status))].join(', ') + ')' : ''));

console.log(`Tablets gooien ${DUUR / 1000} s lang elke ${TEMPO} ms een beurt`);
let beurten = 0;
const einde = Date.now() + DUUR;
await Promise.all(tablets.map(async (tb, i) => {
  await wacht(i * (TEMPO / BORDEN));     // niet allemaal tegelijk
  while (Date.now() < einde) {
    const t = x01Toestand(tb.inv());
    if (!t.aan) break;
    const rest = t.aan.rest[t.aan.deelnemer];
    // meestal laag scoren zodat legs lang duren; uitgooien als het kan
    const score = t.aan.uitMogelijk && rest <= 40 && rest % 2 === 0 ? rest : Math.min(Math.floor(Math.random() * 61), Math.max(0, rest - 2));
    const nb = nieuweBeurt(t, score, t.aan.uitMogelijk ? (score === rest ? { darts: 1, dubbel: 1 } : { dubbel: 0 }) : {});
    if (!nb) break;
    tb.s.beurten = [...tb.s.beurten, { id: randomUUID(), ...nb }];
    const start = Date.now();
    const res = await api('/beurten', tb.tok, { wedstrijd: tb.id, versie: tb.s.versie, begint: tb.s.begint, legStarts: tb.s.legStarts, beurten: tb.s.beurten });
    tb.tijden.push(Date.now() - start);
    if (res.status === 200 && res.data.wedstrijd) tb.s.versie = res.data.wedstrijd.versie; else tb.fout++;
    beurten++;
    await wacht(Math.max(0, TEMPO - (Date.now() - start)));
  }
}));
console.log(`  ${beurten} beurten opgeslagen (${(beurten / (DUUR / 1000)).toFixed(1)} per seconde)`);
await wacht(3000);   // laatste gebundelde berichten

console.log('Resultaten');
const tijden = tablets.flatMap((t) => t.tijden);
ok(tablets.every((t) => t.fout === 0), `tablet-API: geen fouten (p50 ${pct(tijden, 0.5)} ms, p95 ${pct(tijden, 0.95)} ms)`);
const totaal = kijkers.reduce((s, k) => s + k.aantal, 0);
const k0 = kijkers[0];
const perSec = [...k0.perSeconde.values()];
const perBordPerSec = k0.aantal / BORDEN / (DUUR / 1000);
ok(Math.max(...perSec) <= 2, `bundelen: hooguit ${Math.max(...perSec)} berichten per bord per klokseconde (gemiddeld ${perBordPerSec.toFixed(2)}; zonder bundelen ${(beurten / BORDEN / (DUUR / 1000)).toFixed(2)})`);
ok(totaal > 0, `${totaal} berichten afgeleverd aan ${KIJKERS} kijkers (${(totaal / (DUUR / 1000)).toFixed(0)} per seconde)`);
const vertraging = kijkers.flatMap((k) => k.vertraging);
ok(pct(vertraging, 0.95) < 1500, `vertraging server → kijker: p50 ${pct(vertraging, 0.5)} ms, p95 ${pct(vertraging, 0.95)} ms, max ${vertraging.reduce((m, x) => Math.max(m, x), 0)} ms`);
// eindstand: rest en legs per bord gelijk aan de tablet
const goed = kijkers.filter((k) => tablets.every((tb) => {
  const t = x01Toestand(tb.inv()), b = k.laatste.get(tb.id);
  return b && b.rest[tb.w.a.id] === (t.aan ? t.aan.rest[tb.w.a.id] : b.rest[tb.w.a.id]) && b.rest[tb.w.b.id] === (t.aan ? t.aan.rest[tb.w.b.id] : b.rest[tb.w.b.id])
    && b.legs[tb.w.a.id] === t.legsGewonnen[tb.w.a.id] && b.legs[tb.w.b.id] === t.legsGewonnen[tb.w.b.id];
})).length;
ok(goed === KIJKERS, `${goed}/${KIJKERS} kijkers hebben aan het eind van alle ${BORDEN} borden de juiste stand`);
const wz = kijkers.reduce((m, k) => Math.max(m, k.wijziging), 0);
// verwacht: per bord "bezig" bij de eerste beurt en "uitgespeeld" als de wedstrijd klaar is
const statussen = BORDEN + tablets.filter((tb) => x01Toestand(tb.inv()).klaar).length;
ok(wz <= statussen, `seintjes "wijziging" per kijker: ${wz} (= statuswijzigingen: ${statussen}; niet per beurt: ${beurten} beurten)`);

for (const k of kijkers) k.c.removeAllChannels();
await org.from('toernooien').delete().eq('id', T);
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
