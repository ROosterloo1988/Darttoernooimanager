// Fase 4: publieksscherm. Openbare toegang via schermcode, realtime-seintjes, instellingen en paginalogica.
// Gebruik: npx supabase db reset && node tests/scherm.test.mjs
import { createClient } from '@supabase/supabase-js';
import * as D from '../packages/dartlogica/src/index.ts';
import * as S from '../packages/dartlogica/src/scherm.ts';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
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
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
const CLUB = '10000000-0000-4000-a000-000000000003';
const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const mw = await login('medewerker@demo.nl');

/* ---------- paginalogica (zonder database) ---------- */
console.log('Paginalogica');
const spelers = (n) => D.range(n).map((i) => ({ id: 'p' + (i + 1), name: 'Speler ' + (i + 1) }));
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
ok(S.schermPaginas('inschrijving', {})[0].soort === 'welkom', 'lege stand → welkom');
ok(S.schermPaginas('afgerond', {})[0].titel === 'Afgelopen', 'afgerond zonder stand → "Afgelopen"');
{
  const leeg = (size) => ({ list: D.range(size / 2).map((i) => ({ br: 'W', r: 0, i, third: false, bye: false, winner: null })) });
  const b = (size) => S.schemaBeeld(leeg(size), 'W', size);
  ok(b(16).delen === 1 && b(32).delen === 2 && b(64).delen === 4 && b(128).delen === 8 && b(2).delen === 1,
    'begin: tot 16 spelers op één pagina, 32 per helft, 64 in kwarten (max ' + S.MAX_PER_KOLOM + ' wedstrijden per kolom)');
}

let simulaties = 0, paginaFout = 0, deelFout = 0, winnaarFout = 0, nuFout = 0, bordFout = 0;
for (const [n, borden, w, l, derde] of [[5, 2, 2, 0, false], [12, 6, 2, 2, false], [16, 4, 2, -1, true], [24, 6, 2, 2, true], [37, 8, 3, 1, false], [64, 8, 2, 2, true], [96, 12, 2, 2, false], [130, 16, 1, 1, true]]) {
  const r = rnd(n * 7 + borden);
  const st = D.nieuweStand('Test', 0);
  st.players = spelers(n);
  Object.assign(st.settings, { boards: borden, wCount: w, lCount: l, thirdW: derde, thirdL: derde });
  ok(S.schermPaginas('bezig', st).map((p) => p.soort).join() === 'welkom', `${n} spelers: inschrijven → welkom`);
  st.phase = 'pools';
  ok(S.schermPaginas('bezig', st).map((p) => p.soort).join() === 'indeling', `${n} spelers: indeling → "poule-indeling wordt gemaakt"`);
  D.poulesLoten(st, D.proposals(n, borden, 10, w, l)[0].sizes, r);
  st.phase = 'poolplay';
  const pp = S.schermPaginas('bezig', st);
  ok(pp.every((p) => p.soort === 'poules') && pp.flatMap((p) => p.poules).length === st.pools.length && pp.every((p) => p.poules.length <= S.MAX_POULES),
    `${n} spelers: ${st.pools.length} poules over ${pp.length} pagina('s), max ${S.MAX_POULES} per pagina`);
  for (const p of st.pools) p.ranking = D.shuffle(p.players, r);
  ok(D.koGenerate(st, r) === true, `${n} spelers: knock-out gemaakt`);
  st.phase = 'knockout';
  D.koRefresh(st);
  for (let stap = 0; stap < 2000; stap++) {
    const res = D.koResolve(st);
    const pag = S.schermPaginas('bezig', st);
    if (!pag.length) paginaFout++;
    for (const key of ['W', 'L']) {
      const br = st.ko.brackets[key]; if (!br || br.size < 2) continue;
      const { start, delen } = S.schemaBeeld(res, key, br.size);
      const sp = pag.filter((p) => p.soort === 'schema' && p.key === key);
      if (sp.length !== delen || sp.some((p) => p.start !== start)) paginaFout++;
      // nog te spelen wedstrijden vallen nooit weg; per kolom nooit meer dan MAX_PER_KOLOM
      if (res.list.some((x) => x.br === key && !x.third && !x.bye && !x.winner && x.r < start)) paginaFout++;
      if ((br.size >> (start + 1)) / delen > S.MAX_PER_KOLOM) paginaFout++;
      if (br.size <= 16 && start !== 0) paginaFout++;
      // elke wedstrijd van de getoonde rondes staat in precies één deel
      for (const r2 of S.schemaRondes(br.size, start)) {
        const tot = D.range(delen).flatMap((d) => S.wedstrijdenInDeel(res, key, br.size, r2, d, delen).map((x) => x.id));
        const echt = res.list.filter((x) => x.br === key && x.r === r2 && !x.third).length;
        const nPer = br.size >> (r2 + 1);
        if (nPer >= delen ? (tot.length !== echt || new Set(tot).size !== echt) : tot.length !== echt * delen) deelFout++;
      }
    }
    const klaar = D.koKlaar(st);
    if (klaar !== (pag[0].soort === 'winnaars')) winnaarFout++;
    if (!klaar && !pag.some((p) => p.soort === 'nu')) nuFout++;
    if (S.schermPaginas('bezig', st, { wisseltijd: 20, nu_en_straks: false }).some((p) => p.soort === 'nu')) nuFout++;
    const bn = S.bordenNu(st, res);
    if (bn.length !== st.ko.boards.length || bn.some((b) => b.wedstrijd && b.wedstrijd.meta.board !== b.n)) bordFout++;
    const rij = S.wachtrij(res);
    if (rij.some((d) => d.status !== 'gereed')) bordFout++;
    if (klaar) {
      const win = S.winnaarsOverzicht(st);
      for (const x of win) {
        const bs = D.koBracketState(st, res, x.key);
        if (x.plekken[0]?.pid !== bs.champion) winnaarFout++;
      }
      break;
    }
    // speel de eerste wedstrijd die op een bord staat
    const op = res.list.find((d) => d.status === 'bord') || res.list.find((d) => d.status === 'gereed');
    D.koSetWinner(st, op.id, op.players[r() < 0.5 ? 0 : 1], stap);
  }
  ok(D.koKlaar(st), `${n} spelers: toernooi tot het eind gespeeld`);
  simulaties++;
}
ok(paginaFout === 0, `altijd pagina's; nooit een open wedstrijd verborgen; max ${S.MAX_PER_KOLOM} per kolom; kleine schema's altijd compleet (${simulaties} toernooien)`);
ok(deelFout === 0, 'grote schema\'s: elke wedstrijd staat in precies één deel');
ok(winnaarFout === 0, 'winnaarspagina verschijnt precies als alles gespeeld is, met de juiste winnaar');
ok(nuFout === 0, '"Nu en straks" alleen tijdens het spelen en alleen als het aan staat');
ok(bordFout === 0, 'borden en wachtrij kloppen met de stand');
ok(S.paginaDuur({ soort: 'winnaars' }, { wisseltijd: 15 }) === 30 && S.paginaDuur({ soort: 'nu' }, { wisseltijd: 15 }) === 15, 'winnaars staan twee keer zo lang');

/* ---------- database ---------- */
console.log('Openbare toegang via schermcode');
const code = (await org.from('toernooien').select('schermcode').eq('id', CLUB).single()).data.schermcode;
ok(/^[0-9a-f]{64}$/.test(code), 'schermcode is 64 tekens (moeilijk te raden)');
let r = await anon.rpc('scherm_ophalen', { p_code: code });
ok(!r.error && r.data?.naam === 'Clubkampioenschap', 'anoniem: scherm opgehaald met de code');
ok(r.data?.aanwezig === 12 && r.data?.versie === 0 && JSON.stringify(r.data.stand) === '{}', 'vóór de start: 12 aanwezig, nog geen stand');
ok(r.data?.scherm?.wisseltijd === 20 && r.data.scherm.nu_en_straks === true, 'standaard: wisseltijd 20 seconden, nu en straks aan');
ok(!JSON.stringify(r.data).includes('@'), 'geen e-mailadressen in de schermgegevens');
r = await anon.rpc('scherm_ophalen', { p_code: code.slice(0, 63) + (code.endsWith('0') ? '1' : '0') });
ok(!r.error && r.data == null, 'verkeerde code: niets');
r = await anon.rpc('scherm_ophalen', { p_code: 'x' });
ok(!r.error && r.data == null, 'te korte code: niets');
r = await anon.from('toernooien').select('schermcode');
ok((r.data ?? []).length === 0, 'anoniem kan de schermcodes niet opvragen');
r = await anon.from('toernooi_stand').select('*');
ok((r.data ?? []).length === 0, 'anoniem kan de standen niet rechtstreeks lezen');

console.log('Realtime-seintjes');
const ontvangen = [];
let kanaal;
for (let poging = 1; poging <= 5 && !kanaal; poging++) {
  const k = anon.channel('scherm:' + code).on('broadcast', { event: 'wijziging' }, (b) => ontvangen.push(b.payload.soort));
  const st = await new Promise((res) => { k.subscribe((s) => { if (s !== 'CLOSED') res(s); }); setTimeout(() => res('TIMEOUT'), 8000); });
  if (st === 'SUBSCRIBED') kanaal = k; else { console.log('  (realtime nog niet klaar: ' + st + ', opnieuw)'); await anon.removeChannel(k); await wacht(2000); }
}
ok(!!kanaal, 'anoniem scherm abonneert zich op het kanaal van het toernooi');
async function seintje(soort, ms = 5000) { const t = Date.now(); while (Date.now() - t < ms) { if (ontvangen.includes(soort)) return Date.now() - t; await wacht(50); } return -1; }

const ins = (await org.from('inschrijvingen').select('id').eq('toernooi_id', CLUB).eq('status', 'aangemeld').is('aanwezig_op', null).limit(1).single()).data;
ontvangen.length = 0;
r = await mw.rpc('inschrijving_aanwezig', { p_id: ins.id, p_aanwezig: true });
let ms = await seintje('aanwezig');
ok(ms >= 0, `inchecken → seintje naar het scherm (${ms} ms)`);
ok((await anon.rpc('scherm_ophalen', { p_code: code })).data.aanwezig === 13, 'scherm telt nu 13 aanwezigen');

ontvangen.length = 0;
r = await mw.rpc('toernooi_starten', { p_toernooi: CLUB, p_versie: 0 });
ms = await seintje('stand');
ok(!r.error && ms >= 0, `inschrijving gesloten → seintje (${ms} ms)`);
let d = (await anon.rpc('scherm_ophalen', { p_code: code })).data;
ok(d.versie === 1 && d.stand.phase === 'pools' && d.stand.players.length === 13, 'scherm ziet de nieuwe stand (versie 1, 13 spelers)');
ok(S.schermPaginas(d.status, d.stand)[0].soort === 'indeling', 'scherm toont "poule-indeling wordt gemaakt"');

const st = structuredClone(d.stand);
D.poulesLoten(st, D.proposals(13, 6, 10, 2, 2)[0].sizes);
st.phase = 'poolplay';
ontvangen.length = 0;
r = await mw.rpc('stand_opslaan', { p_toernooi: CLUB, p_versie: 1, p_stand: st, p_label: 'Poules vastgezet' });
ms = await seintje('stand');
ok(r.data?.ok && ms >= 0 && ms < 3000, `medewerker zet de poules vast → seintje binnen 3 seconden (${ms} ms)`);

console.log('Instellingen');
ontvangen.length = 0;
r = await org.from('toernooien').update({ scherm: { wisseltijd: 8, nu_en_straks: false } }).eq('id', CLUB).select('scherm');
ms = await seintje('toernooi');
ok(!r.error && r.data[0].scherm.wisseltijd === 8 && ms >= 0, `organisator wijzigt de wisseltijd → seintje (${ms} ms)`);
r = await org.from('toernooien').update({ scherm: { wisseltijd: 2, nu_en_straks: true } }).eq('id', CLUB).select('id');
ok(r.error, 'wisseltijd onder 5 seconden geweigerd');
r = await org.from('toernooien').update({ scherm: { wisseltijd: 20 } }).eq('id', CLUB).select('id');
ok(r.error, 'onvolledige instellingen geweigerd');
r = await mw.from('toernooien').update({ scherm: { wisseltijd: 30, nu_en_straks: true } }).eq('id', CLUB).select('id');
ok(!r.data?.length, 'medewerker kan de scherminstellingen niet wijzigen');
ok((await anon.rpc('scherm_ophalen', { p_code: code })).data.scherm.wisseltijd === 8, 'scherm krijgt wisseltijd 8');

console.log('Schermlink vernieuwen');
r = await mw.rpc('schermcode_vernieuwen', { p_toernooi: CLUB });
ok(r.error, 'medewerker kan de link niet vernieuwen');
r = await anon.rpc('schermcode_vernieuwen', { p_toernooi: CLUB });
ok(r.error, 'anoniem kan de link niet vernieuwen');
ontvangen.length = 0;
r = await org.rpc('schermcode_vernieuwen', { p_toernooi: CLUB });
const nieuw = r.data;
ms = await seintje('code');
ok(!r.error && /^[0-9a-f]{64}$/.test(nieuw) && nieuw !== code, 'organisator maakt een nieuwe link');
ok(ms >= 0, `het oude scherm krijgt direct een seintje (${ms} ms)`);
ok((await anon.rpc('scherm_ophalen', { p_code: code })).data == null, 'oude link werkt niet meer');
ok((await anon.rpc('scherm_ophalen', { p_code: nieuw })).data?.naam === 'Clubkampioenschap', 'nieuwe link werkt');
await anon.removeChannel(kanaal);

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
