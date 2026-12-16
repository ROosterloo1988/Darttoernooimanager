// v2: knock-out. Best of per ronde en een lopende wedstrijd die na "ongedaan" aan de tafel op zijn bord blijft.
// Gebruik: node tests/knockout.test.mjs
import { nieuweStand, normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve, koSetWinner, bestOfVoor, rondeSleutel, koRondes } from '../packages/dartlogica/src/index.ts';
import { bordWeergave, koLopendTerugzetten } from '../packages/dartlogica/src/bord.ts';
import { maakAfdrukken } from '../packages/dartlogica/src/afdrukken.ts';
import { pouleWedstrijden, pouleAutoStand, deelnemerSterkte } from '../packages/dartlogica/src/poulestand.ts';
import { koRebuild, qualifiers } from '../packages/dartlogica/src/index.ts';

let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const kopie = (x) => JSON.parse(JSON.stringify(x));

/** 16 spelers, 4 poules, 2 door: winnaarsronde van 8 (kwartfinales), met strijd om plek 3. */
function koStand(borden = 2) {
  const st = normaliseer(nieuweStand('Test'));
  for (let i = 0; i < 16; i++) st.players.push({ id: 'p' + i, name: 'Speler ' + i });
  st.settings.boards = borden; st.settings.wCount = 2; st.settings.lCount = 0; st.settings.thirdW = true;
  poulesLoten(st, [4, 4, 4, 4], () => 0.4); st.phase = 'poolplay';
  for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
  koGenerate(st, () => 0.3); st.phase = 'knockout';
  return st;
}
const opBord = (st, n) => st.ko.boards.find((b) => b.n === n).matchId;

console.log('Best of per ronde');
let st = koStand();
const R = 3, kwart = { r: 0, R, third: false }, halve = { r: 1, R, third: false }, finale = { r: 2, R, third: false }, derde = { r: 2, R, third: true };
ok(rondeSleutel(kwart) === '2' && rondeSleutel(halve) === '1' && rondeSleutel(derde) === 'derde', 'sleutels: kwart 2, halve 1, derde');
ok(bestOfVoor(st.settings, kwart) === 3 && bestOfVoor(st.settings, finale) === 5, 'zonder keuze: knock-out 3, finale 5');
st.settings.bestOfRonden = { 1: 7, 2: 5, derde: 1 };
ok(bestOfVoor(st.settings, kwart) === 5 && bestOfVoor(st.settings, halve) === 7, 'kwart 5, halve 7');
ok(bestOfVoor(st.settings, derde) === 1 && bestOfVoor(st.settings, finale) === 5, 'derde 1, finale blijft 5');
st.settings.bestOfRonden = { 2: 4, 1: 'x' };
ok(bestOfVoor(st.settings, kwart) === 3 && bestOfVoor(st.settings, halve) === 3, 'ongeldige keuze: knock-out');
ok(JSON.stringify(koRondes(8, true)) === JSON.stringify([['2', 'Kwartfinale'], ['1', 'Halve finale'], ['derde', '3e/4e plaats']]), 'rondes van een 8-schema');
ok(koRondes(2, false).length === 0, 'schema van 2: alleen de finale');

st = koStand();
st.settings.bestOfRonden = { 2: 7 };
const w1 = bordWeergave(st, 1);
ok(w1.soort === 'wedstrijd' && w1.wedstrijd.format.legs === 7, 'tablet: kwartfinale best of 7 legs');
const json = JSON.parse(JSON.stringify(st));
ok(normaliseer(json).settings.bestOfRonden[2] === 7, 'blijft bewaard in het JSON-formaat');
const pr = maakAfdrukken(st);
ok(pr.buildDoc('bracketW', null).includes('Kwartfinale · bo7'), 'schema: best of per ronde in de kop');
delete st.settings.bestOfRonden;
ok(!maakAfdrukken(st).buildDoc('bracketW', null).includes(' · bo'), 'zonder keuze: schema zoals voorheen');

console.log('Ongedaan aan de tafel: lopende knock-outwedstrijd blijft op zijn bord');
st = koStand(2);
const k1 = opBord(st, 1), k2 = opBord(st, 2);
ok(k1 && k2 && k1 !== k2, 'twee kwartfinales op de borden');
const voor = kopie(st);
const d1 = koResolve(st).map[k1];
koSetWinner(st, k1, d1.players[0]);
const k3 = opBord(st, 1);
ok(k3 && k3 !== k1 && k3 !== k2, 'bord 1 krijgt de volgende kwartfinale');
const d3 = koResolve(st).map[k3];
// "ongedaan": de stand van vóór de uitslag komt terug, met k1 weer op bord 1
const terug = kopie(voor);
ok(opBord(terug, 1) === k1, 'na ongedaan staat k1 weer op bord 1');
ok(koLopendTerugzetten(terug, 1, k3, d3.players[1], d3.players[0]) === true, 'k3 loopt al: terugzetten');
ok(opBord(terug, 1) === k3 && opBord(terug, 2) === k2, 'bord 1: k3, bord 2: k2');
const r1 = koResolve(terug).map[k1];
ok(!r1.winner && r1.status === 'gereed', 'k1 gaat terug in de wachtrij');
ok(terug.ko.m[k3].board === 1 && !terug.ko.m[k1].board, 'meta klopt');
ok(koLopendTerugzetten(terug, 1, k3, d3.players[0], d3.players[1]) === false, 'tweede keer: niets te doen');
koSetWinner(terug, k2, koResolve(terug).map[k2].players[0]);
ok(opBord(terug, 2) === k1, 'bord 2 vrij: k1 komt daar aan de beurt');

console.log('Afhankelijke wedstrijd: wordt niet teruggezet');
st = koStand(2);
const q = koResolve(st).list.filter((d) => d.br === 'W' && d.r === 0 && !d.bye);
for (const d of q) { koSetWinner(st, d.id, koResolve(st).map[d.id].players[0]); }
const h = opBord(st, 1) || opBord(st, 2);
const dh = koResolve(st).map[h];
ok(dh && dh.r === 1, 'halve finale op een bord: ' + h);
// de uitslag van een kwartfinale die naar deze halve finale leidt, ongedaan: de halve finale is niet meer speelbaar
const st2 = kopie(st);
const bron = q.find((d) => dh.players.includes(koResolve(st).map[d.id].winner));
st2.ko.m[bron.id].winner = null;
const n = st2.ko.boards.find((b) => b.matchId === h).n;
st2.ko.boards.find((b) => b.n === n).matchId = null; st2.ko.m[h].board = null;
ok(koLopendTerugzetten(st2, n, h, dh.players[0], dh.players[1]) === false, 'halve finale hangt af van de ongedane uitslag: niet terugzetten');
ok(koLopendTerugzetten(st, n, 'W:9:9', 'x', 'y') === false, 'onbekende wedstrijd: niets');
const st3 = kopie(st); st3.phase = 'poolplay';
ok(koLopendTerugzetten(st3, n, h, dh.players[0], dh.players[1]) === false, 'niet in de knock-out: niets');

console.log('\nVrijlotingen naar de sterkste poule-uitslag');
/** 24 spelers, 6 poules van 4, 2 door: 12 in een schema van 16, dus 4 vrijlotingen voor 6 poulewinnaars.
 *  Elke poule: de eerste speler wint alles. In de poules uit `ruim` wint de winnaar 2-0, anders 2-1. */
function sterkteStand(ruim, rnd = () => 0.5, compleet = true) {
  const st = normaliseer(nieuweStand('Test'));
  for (let i = 0; i < 24; i++) st.players.push({ id: 'p' + i, name: 'Speler ' + i });
  st.settings.boards = 4; st.settings.wCount = 2; st.settings.lCount = 0;
  poulesLoten(st, [4, 4, 4, 4, 4, 4], () => 0.4); st.phase = 'poolplay';
  st.pools.forEach((p, pi) => {
    p.uitslagen = {};
    const ws = pouleWedstrijden(p);
    ws.forEach((w, k) => {
      if (!compleet && pi === 0 && k === ws.length - 1) return;
      const ia = p.players.indexOf(w.a), ib = p.players.indexOf(w.b), wint = ia < ib ? w.a : w.b;
      const krap = ia !== 0 && ib !== 0 ? false : !ruim.includes(pi);
      p.uitslagen[String(w.nr)] = { a: w.a, b: w.b, w: wint, la: wint === w.a ? 2 : (krap ? 1 : 0), lb: wint === w.b ? 2 : (krap ? 1 : 0) };
    });
    pouleAutoStand(st, pi);
  });
  if (compleet) { koGenerate(st, rnd); st.phase = 'knockout'; }
  return st;
}
const vrijVan = (st) => koResolve(st).list.filter((d) => d.br === 'W' && d.bye).map((d) => d.winner).sort();
const winnaars = (st, ruim) => ruim.map((pi) => st.pools[pi].players[0]).sort();
let goed = 0;
for (let seed = 1; seed <= 12; seed++) {
  let x = seed; const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  const ruim = [[0, 1, 2, 3], [2, 3, 4, 5], [0, 2, 4, 5]][seed % 3];
  const s = sterkteStand(ruim, rnd);
  if (JSON.stringify(vrijVan(s)) === JSON.stringify(winnaars(s, ruim))) goed++;
}
ok(goed === 12, `vrijlotingen naar de 4 winnaars met het beste legsaldo (${goed}/12 seeds)`);
st = sterkteStand([1, 3, 4, 5]);
const pouleVan = {}; st.pools.forEach((p, pi) => p.players.forEach((id) => (pouleVan[id] = pi)));
const helft = {}; st.ko.brackets.W.slots.forEach((id, s) => { if (id) (helft[pouleVan[id]] ??= []).push(s >> 3); });
ok(Object.values(helft).every((h) => h.length === 2 && h[0] !== h[1]), 'spelers uit dezelfde poule blijven in verschillende helften');
ok(koRebuild(st, 'W', () => 0.9) === true && JSON.stringify(vrijVan(st)) === JSON.stringify(winnaars(st, [1, 3, 4, 5])), 'opnieuw indelen houdt de vrijlotingen bij de sterkste winnaars');
const sterk = deelnemerSterkte(st.pools);
ok(sterk && sterk[st.pools[1].players[0]] === sterk[st.pools[3].players[0]] && sterk[st.pools[1].players[0]] < sterk[st.pools[0].players[0]], 'gelijke uitslag: gelijke rang; 2-0 sterker dan 2-1');
ok(deelnemerSterkte(sterkteStand([0], undefined, false).pools) === null, 'poule niet volledig gespeeld: geen sterkte (het lot beslist)');
ok(deelnemerSterkte(koStand().pools) === null, 'aangetikte eindstanden zonder uitslagen: geen sterkte');
const zonder = koStand();
ok(koResolve(zonder).list.filter((d) => d.bye).length === 0 && qualifiers(zonder.pools, 2, 0).W.length === 8, 'zonder uitslagen werkt het schema zoals voorheen');

console.log(`\n${checks - fouten}/${checks} controles geslaagd`);
process.exit(fouten ? 1 : 0);
