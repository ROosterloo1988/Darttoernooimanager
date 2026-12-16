// Simulator (v2 fase 9): virtuele tablets spelen een heel toernooi via de echte API, met wegvallende verbindingen,
// verloren antwoorden, dubbele verzoeken, ongedaan maken en herstarts. Een virtuele wedstrijdtafel tikt
// onbesliste poules aan, maakt de knock-out en rondt af. Daarna wordt alles nagerekend.
//
// Scenario's (zoals in het v2-plan):  enkel   = 24 spelers, 4 borden (6 poules van 4, dan winnaars- en verliezersronde)
//                                      koppels = 16 koppels, 4 borden (4 poules van 4, dan winnaars- en verliezersronde)
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/simulator/simulator.mjs [enkel|koppels|alle] [--seed=N] [--rustig]
//   --rustig: zonder netwerkstoringen (om een fout in de storingen te onderscheiden van een fout in het spel)
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikkenHandmatig, koGenerate, koKlaar, koResolve, eindresultaten, pouleAf } from '../../packages/dartlogica/src/index.ts';
import { pouleStand, pouleWedstrijden, tiebreakersVan } from '../../packages/dartlogica/src/poulestand.ts';
import { x01Toestand } from '../../packages/dartlogica/src/x01.ts';
import { totaal } from '../../packages/dartlogica/src/statistieken.ts';
import { Netwerk, VirtueleTablet, wacht } from './tablet.mjs';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const APP = process.env.APP_URL || 'http://localhost:3000';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith('--' + n + '=')); return a ? a.split('=')[1] : d; };
const SEED = Number(arg('seed', Date.now() % 100000));
const RUSTIG = process.argv.includes('--rustig');
const KEUZE = process.argv.slice(2).find((x) => !x.startsWith('--')) || 'alle';
const MAX_DUUR = Number(process.env.MAX_DUUR || 600) * 1000;

let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
/** Herhaalbaar toeval (mulberry32). */
function toeval(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const org = createClient(URL, KEY, opts);
const beheer = createClient(URL, SERVICE, opts);
{ const { error } = await org.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' }); if (error) throw error; }
const { data: { user } } = await org.auth.getUser();
const stand = async (T) => (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;

/** Wedstrijdtafel: wijziging op de stand met versiecontrole (opnieuw proberen bij een botsing met een tablet). */
async function tafel(T, label, wijzig) {
  for (let i = 0; i < 30; i++) {
    const h = await stand(T);
    const st = normaliseer(h.stand);
    if (wijzig(st) === false) return false;
    const r = await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: h.versie, p_stand: st, p_label: label });
    if (r.error) throw new Error(label + ': ' + r.error.message);
    if (r.data.ok) return true;
    await wacht(20 + Math.random() * 50);
  }
  throw new Error(label + ': blijft botsen');
}

async function scenario({ naam, koppels, aantal, borden, poules, wCount, lCount }) {
  const rnd = toeval(SEED + (koppels ? 7 : 0));
  const t0 = Date.now();
  console.log(`\n=== ${naam}: ${aantal} ${koppels ? 'koppels' : 'spelers'}, ${borden} borden (seed ${SEED}${RUSTIG ? ', zonder storingen' : ''}) ===`);
  let r = await org.from('toernooien').insert({
    eigenaar_id: user.id, naam: 'Simulator ' + naam, datum: '2027-12-04', borden, modus: 'tablet', type: koppels ? 'koppels' : 'enkel',
    status: 'inschrijving', formats: { poule: { start: 301 }, ko: { start: 501 } },
  }).select('id').single();
  if (r.error) throw r.error;
  const T = r.data.id;
  for (let i = 1; i <= aantal; i++) {
    const res = koppels
      ? await org.rpc('koppel_toevoegen', { p_toernooi: T, p_naam1: `Sim ${i}A`, p_naam2: `Sim ${i}B`, p_team: null, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null })
      : await org.rpc('inschrijving_toevoegen', { p_toernooi: T, p_naam: `Sim Speler ${i}`, p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
    if (res.error) throw res.error;
  }
  const tokens = [];
  for (let n = 1; n <= borden; n++) {
    const code = (await org.rpc('koppelcode_maken', { p_toernooi: T, p_bord: n })).data.code;
    const k = await fetch(APP + '/api/bord/koppelen', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.98.' + n + '.' + Math.floor(rnd() * 250) }, body: JSON.stringify({ code }) });
    tokens.push((await k.json()).token);
  }
  await org.rpc('live_zetten', { p_toernooi: T, p_aan: true });
  const h0 = await org.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle();
  const st0 = await org.rpc('toernooi_starten', { p_toernooi: T, p_versie: h0.data?.versie ?? 0 });
  if (st0.error) throw st0.error;
  await tafel(T, 'poules loten', (st) => { poulesLoten(st, poules, rnd); st.phase = 'poolplay'; });
  ok(true, `toernooi gestart, ${poules.length} poules geloot`);

  // tablets
  // knock-outwedstrijden die door een ongedane uitslag (even) geen vaste spelers meer hadden: vervallen is daar terecht,
  // ook als de tafel of tablet de uitslag daarna opnieuw bevestigt
  const geraakt = new Set();
  const kans = RUSTIG ? { uitval: 0, verloren: 0, dubbel: 0 } : {};
  const tablets = tokens.map((token, i) => new VirtueleTablet({
    naam: 'Bord ' + (i + 1), token, rnd, niveau: 35 + rnd() * 45, net: new Netwerk(APP, rnd, kans),
    ongedaanKans: RUSTIG ? 0 : 0.02, herstartKans: RUSTIG ? 0 : 0.003,
    nogGeldig: async (sleutel, a, b) => {
      if (geraakt.has(sleutel)) return false;
      const d = koResolve(normaliseer((await stand(T)).stand)).map[sleutel];
      return !!d && d.ready && !d.winner && d.players.includes(a) && d.players.includes(b);
    },
  }));
  const stop = { nu: false };
  const lopend = tablets.map((t) => t.draai(stop).catch((e) => { t.meldingen.push('fout: ' + e.message); }));

  // wedstrijdtafel
  let fase = 'poules', afgerond = false, aangetikt = 0, ongedaan = 0, volgendeIngreep = Date.now() + 2000;
  const ongedaanPer = { poules: 0, 'knock-out': 0 };
  const ingrepen = RUSTIG ? 0 : 2;     // per fase
  const einde = Date.now() + MAX_DUUR;
  while (Date.now() < einde) {
    await wacht(250);
    // de tafel maakt af en toe de laatste bevestiging van een tablet ongedaan; die tablet bevestigt opnieuw
    if (ongedaanPer[fase] < ingrepen && Date.now() > volgendeIngreep) {
      volgendeIngreep = Date.now() + 2500;
      const laatste = (await org.from('toernooi_stappen').select('label').eq('toernooi_id', T).order('id', { ascending: false }).limit(1)).data?.[0];
      if (laatste?.label?.startsWith('Bord ')) {
        const voor = koResolve(normaliseer((await stand(T)).stand)).map;
        const u = await org.rpc('stand_ongedaan', { p_toernooi: T });
        if (!u.error) {
          const na = koResolve(normaliseer((await stand(T)).stand)).map;
          for (const [k, d] of Object.entries(voor)) if (d.ready && !d.winner && !(na[k]?.ready && na[k].players.every((x, j) => x === d.players[j]))) geraakt.add(k); ongedaan++; ongedaanPer[fase]++; console.log(`  … tafel: "${laatste.label.slice(0, 70)}" ongedaan gemaakt`); }
      }
    }
    const st = normaliseer((await stand(T)).stand);
    if (st.phase === 'poolplay') {
      // onbesliste gelijke stand: de tafel tikt de eindstand aan (in de volgorde van de stand)
      for (let i = 0; i < st.pools.length; i++) {
        const p = st.pools[i];
        if (pouleAf(p) || !pouleStand(p, tiebreakersVan(st)).compleet) continue;
        await tafel(T, 'eindstand aantikken', (s) => {
          const q = s.pools[i];
          if (pouleAf(q)) return false;
          const vg = pouleStand(q, tiebreakersVan(s)).volgorde;
          for (const pid of vg) if (!q.ranking.includes(pid) && q.ranking.length < q.players.length) plaatsTikkenHandmatig(s, i, pid);
        });
        aangetikt++;
      }
      if (st.pools.every(pouleAf)) {
        await tafel(T, 'knock-out maken', (s) => {
          if (s.phase !== 'poolplay') return false;
          s.settings.wCount = wCount; s.settings.lCount = lCount;
          const g = koGenerate(s, rnd);
          if (g !== true) throw new Error('knock-out: ' + g);
          s.phase = 'knockout';
        });
        fase = 'knock-out'; volgendeIngreep = Date.now() + 4000;
        console.log(`  … poules klaar na ${((Date.now() - t0) / 1000).toFixed(0)} s, knock-out gemaakt`);
      }
    } else if (st.phase === 'knockout' && koKlaar(st)) {
      const res = await org.rpc('toernooi_afronden', { p_toernooi: T, p_resultaten: eindresultaten(st) });
      if (res.error) throw res.error;
      afgerond = true;
      break;
    }
  }
  // tablets krijgen "klaar" en stoppen; anders na een poos afbreken
  const tAf = Date.now();
  while (Date.now() - tAf < 15000 && !tablets.every((t) => t.klaar)) await wacht(100);
  stop.nu = true;
  await Promise.all(lopend);
  const duur = (Date.now() - t0) / 1000;

  console.log('Controles');
  ok(afgerond, `toernooi helemaal gespeeld en afgerond in ${duur.toFixed(0)} s (fase: ${fase})`);
  ok(tablets.every((t) => t.klaar), 'alle tablets zien "toernooi klaar"');
  const st = normaliseer((await stand(T)).stand);
  const { data: ws } = await beheer.from('wedstrijden').select('id, sleutel, status, winnaar, deelnemer_a, deelnemer_b, format, begint, bord').eq('toernooi_id', T);
  const bevestigd = ws.filter((w) => w.status === 'bevestigd');
  ok(!ws.some((w) => ['klaar', 'bezig', 'uitgespeeld'].includes(w.status)), `geen wedstrijden blijven hangen (${ws.length} rijen: ${bevestigd.length} bevestigd, ${ws.length - bevestigd.length} vervallen)`);

  // verwachte aantallen
  const pouleWs = st.pools.reduce((n, p) => n + pouleWedstrijden(p).length, 0);
  const res = koResolve(st);
  const koWs = res.list.filter((d) => !d.bye);
  ok(bevestigd.filter((w) => w.sleutel.startsWith('P:')).length === pouleWs, `alle ${pouleWs} poulewedstrijden op een tablet gespeeld en bevestigd`);
  ok(bevestigd.filter((w) => !w.sleutel.startsWith('P:')).length === koWs.length, `alle ${koWs.length} knock-outwedstrijden op een tablet gespeeld en bevestigd`);

  // stand = beurten: per bevestigde wedstrijd de toestand uit de database narekenen
  const leden = {};
  for (const p of st.players) leden[p.id] = p.leden?.length ? p.leden : [p.id];
  let klopt = 0, nietKlopt = [];
  const beurtenVan = async (id) => (await beheer.from('beurten').select('id, set_nr, leg_nr, volgnr, deelnemer, persoon_id, score, darts, darts_op_dubbel, ongedaan').eq('wedstrijd_id', id).order('set_nr').order('leg_nr').order('volgnr')).data;
  const legsVan = async (id) => (await beheer.from('wedstrijd_legs').select('set_nr, leg_nr, startspelers').eq('wedstrijd_id', id)).data;
  const toestanden = new Map();
  for (const w of bevestigd) {
    const [bs, ls] = await Promise.all([beurtenVan(w.id), legsVan(w.id)]);
    const t = x01Toestand({
      format: w.format, a: { id: w.deelnemer_a, leden: leden[w.deelnemer_a] }, b: { id: w.deelnemer_b, leden: leden[w.deelnemer_b] }, begint: w.begint,
      legStarts: ls.filter((l) => l.startspelers && Object.keys(l.startspelers).length).map((l) => ({ set: l.set_nr, leg: l.leg_nr, startspelers: l.startspelers })),
      beurten: bs.map((b) => ({ id: b.id, set: b.set_nr, leg: b.leg_nr, nr: b.volgnr, deelnemer: b.deelnemer, persoon: b.persoon_id, score: b.score, darts: b.darts ?? undefined, dubbel: b.darts_op_dubbel, ongedaan: b.ongedaan })),
    });
    toestanden.set(w.id, { t, bs });
    let goed = t.klaar && t.winnaar === w.winnaar && t.fouten.length === 0;
    if (w.sleutel.startsWith('P:')) {
      const [, pn, nr] = w.sleutel.split(':');
      const u = st.pools.find((p) => p.name === pn)?.uitslagen?.[nr];
      goed = goed && !!u && u.w === w.winnaar && u.la + u.lb === t.legsTotaal[w.deelnemer_a] + t.legsTotaal[w.deelnemer_b];
    } else {
      goed = goed && res.map[w.sleutel]?.winner === w.winnaar;
    }
    if (goed) klopt++; else nietKlopt.push(w.sleutel);
  }
  ok(klopt === bevestigd.length, `uitslag in de stand = beurten in de database (${klopt}/${bevestigd.length})` + (nietKlopt.length ? ': ' + nietKlopt.slice(0, 5).join(', ') : ''));

  // geen invoer kwijt: de laatste lijst van de tablet = de database
  let zelfde = 0, verschil = [];
  for (const tb of tablets) for (const [id, l] of tb.gespeeld) {
    const db = toestanden.get(id);
    if (!db) continue;
    const a = l.beurten.filter((b) => !b.ongedaan).map((b) => b.id).sort().join(), b = db.bs.filter((x) => !x.ongedaan).map((x) => x.id).sort().join();
    if (a === b) zelfde++; else verschil.push(id.slice(0, 8));
  }
  ok(verschil.length === 0, `tablet en database hebben dezelfde beurten (${zelfde} wedstrijden)` + (verschil.length ? ', verschil bij ' + verschil.join(', ') : ''));
  const kwijt = tablets.reduce((n, t) => n + t.tel.kwijt, 0), conflicten = tablets.reduce((n, t) => n + t.tel.conflicten, 0);
  ok(kwijt === 0, `geen invoer kwijtgeraakt door storingen (${conflicten} conflicten, ${kwijt} beurten kwijt)`);

  // statistieken
  const { data: regels } = await beheer.from('wedstrijd_statistieken').select('wedstrijd_id, deelnemer, persoon_id, punten, darts, legs_gewonnen').eq('toernooi_id', T);
  let statsGoed = 0;
  for (const w of bevestigd) {
    const { t } = toestanden.get(w.id);
    const rs = regels.filter((x) => x.wedstrijd_id === w.id && (koppels ? x.persoon_id == null : true));
    const a = rs.find((x) => x.deelnemer === w.deelnemer_a), b = rs.find((x) => x.deelnemer === w.deelnemer_b);
    if (a && b && a.punten === t.stats[w.deelnemer_a].punten && b.darts === t.stats[w.deelnemer_b].darts && a.legs_gewonnen === t.legsTotaal[w.deelnemer_a]) statsGoed++;
  }
  ok(statsGoed === bevestigd.length, `statistieken kloppen per wedstrijd (${statsGoed}/${bevestigd.length})`);
  const gem = totaal(regels.filter((x) => koppels ? x.persoon_id == null : true).map((x) => ({ ...x, persoon: x.persoon_id, first9_punten: 0, first9_darts: 0, n180: 0, n140: 0, n100: 0, hoogste_finish: null, checkouts: 0, darts_op_dubbel: 0, kortste_leg: null })));
  ok(gem.darts > 0, `in totaal ${gem.darts} darts gegooid, gemiddelde ${gem.gemiddelde?.toFixed(1)}`);

  // eindresultaten en live
  const { data: t1 } = await org.from('toernooien').select('status').eq('id', T).single();
  ok(t1.status === 'afgerond', 'toernooi staat op afgerond');
  const winnaar = res.list.find((d) => d.br === 'W' && d.r === d.R - 1 && !d.third)?.winner;
  ok(!!winnaar, `winnaar: ${st.players.find((p) => p.id === winnaar)?.name}`);
  const code = (await beheer.from('toernooien').select('livecode').eq('id', T).single()).data.livecode;
  const live = (await createClient(URL, KEY, opts).rpc('live_ophalen', { p_code: code })).data;
  const vanBevestigd = regels.filter((x) => bevestigd.some((w) => w.id === x.wedstrijd_id)).length;
  ok(live && live.borden.length === 0 && live.statistieken.length === vanBevestigd,
    `livepagina: geen borden meer bezig, statistieken van alle bevestigde wedstrijden (${live?.borden.length} borden, ${live?.statistieken.length}/${vanBevestigd} regels)`);

  // verslag
  const som = (f) => tablets.reduce((n, t) => n + f(t), 0);
  console.log(`  Verslag: ${som((t) => t.tel.beurten)} beurten, ${som((t) => t.tel.ongedaan)} ongedaan, ${som((t) => t.net.tel.verzoeken)} verzoeken;` +
    ` storingen: ${som((t) => t.net.tel.uitvallen)}× offline (${som((t) => t.net.tel.offline)} verzoeken niet verstuurd),` +
    ` ${som((t) => t.net.tel.verloren)} antwoorden verloren, ${som((t) => t.net.tel.dubbel)} dubbel verstuurd, ${som((t) => t.tel.herstarts)} herstarts;` +
    ` tafel: ${ongedaan} bevestigingen ongedaan (poules ${ongedaanPer.poules}, knock-out ${ongedaanPer['knock-out']}), ${aangetikt} poules aangetikt;` +
    ` ${som((t) => t.tel.vervallen) + som((t) => t.tel.vervallenKo) + som((t) => t.tel.vervallenAfhankelijk)} beurten vervielen doordat de tafel een wedstrijd afhandelde`);
  const meldingen = tablets.flatMap((t) => t.meldingen);
  if (meldingen.length) console.log('  Meldingen van tablets:\n    ' + [...new Set(meldingen)].slice(0, 15).join('\n    '));
  ok(som((t) => t.tel.vervallen) === 0, `poules: ongedaan aan de tafel laat lopende wedstrijden staan (${som((t) => t.tel.vervallen)} beurten vervallen)`);
  ok(som((t) => t.tel.vervallenKo) === 0, `knock-out: ongedaan aan de tafel laat lopende wedstrijden staan (${som((t) => t.tel.vervallenKo)} beurten vervallen;` +
    ` ${som((t) => t.tel.vervallenAfhankelijk)} terecht, want afhankelijk van de ongedane uitslag)`);
  ok(tablets.every((t) => t.tel.geweigerd === 0), `geen bevestiging geweigerd (${som((t) => t.tel.bevestigd)} bevestigd)`);

  await org.from('toernooien').delete().eq('id', T);
}

const SCENARIOS = {
  enkel: { naam: 'enkel', koppels: false, aantal: 24, borden: 4, poules: [4, 4, 4, 4, 4, 4], wCount: 2, lCount: 1 },
  koppels: { naam: 'koppels', koppels: true, aantal: 16, borden: 4, poules: [4, 4, 4, 4], wCount: 2, lCount: 1 },
};
for (const k of KEUZE === 'alle' ? Object.keys(SCENARIOS) : [KEUZE]) await scenario(SCENARIOS[k]);
console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''} (seed ${SEED})`);
process.exit(fouten ? 1 : 0);
