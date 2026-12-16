// v2 fase 5: poulestand met tiebreakers, automatische eindstand, handmatige overschrijving en de bordweergave.
// Gebruik: node tests/poulestand.test.mjs
import { poolSchedule, plaatsTikkenHandmatig, normaliseer, nieuweStand } from '../packages/dartlogica/src/index.ts';
import {
  pouleStand, pouleWedstrijden, volgendePouleWedstrijd, pouleUitslagZetten, pouleUitslagWissen, pouleAutoStand,
  tiebreakersZetten, tiebreakersVan, leesPouleSleutel, pouleSleutel, uitslagTekst, STANDAARD_TIEBREAKERS,
} from '../packages/dartlogica/src/poulestand.ts';
import { bordWeergave } from '../packages/dartlogica/src/bord.ts';

let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const gelijkLijst = (x, y) => JSON.stringify(x) === JSON.stringify(y);

/** Stand in de poulefase met één poule van de gegeven spelers op bord 1. */
function stand(ids = ['a', 'b', 'c', 'd']) {
  const st = normaliseer(nieuweStand('Test'));
  st.players = ids.map((id) => ({ id, name: id.toUpperCase() }));
  st.settings.boards = 2;
  st.pools = [{ name: 'A', board: 1, players: [...ids], ranking: [] }];
  st.phase = 'poolplay';
  return st;
}
/** Uitslag voor wedstrijd nr met winnaar w en legs; gemiddelde via punten/darts. */
function speel(st, nr, w, lw = 2, lv = 0, gem = {}) {
  const g = pouleWedstrijden(st.pools[0])[nr - 1];
  const v = w === g.a ? g.b : g.a;
  const [la, lb] = w === g.a ? [lw, lv] : [lv, lw];
  const u = { a: g.a, b: g.b, w, la, lb };
  if (gem[g.a]) { u.pa = gem[g.a] * 10; u.da = 30; }
  if (gem[g.b]) { u.pb = gem[g.b] * 10; u.db = 30; }
  void v;
  return pouleUitslagZetten(st, g.sleutel, u);
}
const wedstrijdTussen = (st, x, y) => pouleWedstrijden(st.pools[0]).find((w) => (w.a === x && w.b === y) || (w.a === y && w.b === x));
function speelTussen(st, x, y, w, lw = 2, lv = 0, gem = {}) {
  const g = wedstrijdTussen(st, x, y);
  return speel(st, g.nr, w, lw, lv, gem);
}

console.log('Sleutels en schema');
ok(pouleSleutel('B', 4) === 'P:B:4' && gelijkLijst(leesPouleSleutel('P:B:4'), { poule: 'B', nr: 4 }), 'sleutel P:<poule>:<nr>');
ok(leesPouleSleutel('W:1:0') === null, 'knock-outsleutel is geen poulesleutel');
let st = stand();
let ws = pouleWedstrijden(st.pools[0]);
ok(ws.length === 6 && ws.every((w, i) => w.nr === i + 1 && w.uitslag === null), '4 spelers: 6 wedstrijden, nog zonder uitslag');
ok(gelijkLijst(ws.map((w) => [w.a, w.b, w.teller]), poolSchedule(['a', 'b', 'c', 'd']).map((g) => [g.a, g.b, g.t])), 'zelfde volgorde en tellers als poolSchedule (de briefjes)');
ok(volgendePouleWedstrijd(st.pools[0]).nr === 1, 'eerst wedstrijd 1');
ok(gelijkLijst(tiebreakersVan(st), STANDAARD_TIEBREAKERS), 'standaard: saldo, onderling, gemiddelde, legs');

console.log('Uitslagen en stand');
ok(speel(st, 1, ws[0].a) === true, 'uitslag wedstrijd 1 vastgelegd');
ok(volgendePouleWedstrijd(st.pools[0]).nr === 2, 'daarna wedstrijd 2');
ok(typeof pouleUitslagZetten(st, 'P:A:2', { a: 'x', b: 'y', w: 'x', la: 2, lb: 0 }) === 'string', 'verkeerde spelers geweigerd');
ok(typeof pouleUitslagZetten(st, 'P:Z:1', { a: 'a', b: 'b', w: 'a', la: 2, lb: 0 }) === 'string', 'onbekende poule geweigerd');
ok(typeof pouleUitslagZetten(st, ws[1].sleutel, { a: ws[1].a, b: ws[1].b, w: 'q', la: 2, lb: 0 }) === 'string', 'winnaar moet meespelen');
let ps = pouleStand(st.pools[0]);
ok(ps.gespeeld === 1 && ps.totaal === 6 && !ps.compleet, '1 van 6 gespeeld');
ok(ps.rijen[0].id === ws[0].a && ps.rijen[0].punten === 1 && ps.rijen[0].saldo === 2, 'winnaar bovenaan met 1 punt en saldo +2');
ok(st.pools[0].ranking.length === 0, 'nog geen eindstand');

console.log('Duidelijke eindstand → automatisch');
st = stand();
// a wint alles, b wint van c en d, c wint van d
for (const [x, y, w] of [['a', 'b', 'a'], ['a', 'c', 'a'], ['a', 'd', 'a'], ['b', 'c', 'b'], ['b', 'd', 'b'], ['c', 'd', 'c']]) speelTussen(st, x, y, w);
ps = pouleStand(st.pools[0]);
ok(ps.compleet && gelijkLijst(ps.volgorde, ['a', 'b', 'c', 'd']), 'stand: a, b, c, d');
ok(gelijkLijst(st.pools[0].ranking, ['a', 'b', 'c', 'd']) && st.pools[0].rankingBron === 'auto', 'eindstand automatisch ingevuld (bron: auto)');
ok(volgendePouleWedstrijd(st.pools[0]) === null, 'geen wedstrijden meer');
ok(pouleUitslagWissen(st, wedstrijdTussen(st, 'c', 'd').sleutel) && st.pools[0].ranking.length === 0, 'uitslag wissen: automatische eindstand vervalt');
speelTussen(st, 'c', 'd', 'c');
ok(st.pools[0].ranking.length === 4, 'weer gespeeld: eindstand terug');

console.log('Tiebreakers');
st = stand(['a', 'b', 'c']);
// iedereen 1 keer gewonnen; legsaldo beslist: a wint 2-0, b wint 2-1, c wint 2-1
speelTussen(st, 'a', 'b', 'a', 2, 0);
speelTussen(st, 'b', 'c', 'b', 2, 1);
speelTussen(st, 'c', 'a', 'c', 2, 1);
ps = pouleStand(st.pools[0]);
// saldo: a +2-1=+1, b -2+1=-1, c -1+1=0
ok(gelijkLijst(ps.volgorde, ['a', 'c', 'b']) && ps.gelijk.length === 0, 'gelijke punten → legsaldo: a (+1), c (0), b (−1)');
st = stand(['a', 'b', 'c', 'd']);
// a en b 2 punten en gelijk saldo; a won onderling
speelTussen(st, 'a', 'b', 'a', 2, 1);
speelTussen(st, 'a', 'c', 'c', 2, 1);
speelTussen(st, 'a', 'd', 'a', 2, 1);
speelTussen(st, 'b', 'c', 'b', 2, 1);
speelTussen(st, 'b', 'd', 'b', 2, 1);
speelTussen(st, 'c', 'd', 'd', 2, 1);
ps = pouleStand(st.pools[0]);
const pt = Object.fromEntries(ps.rijen.map((r) => [r.id, r.punten]));
ok(pt.a === 2 && pt.b === 2 && ps.rijen.find((r) => r.id === 'a').saldo === ps.rijen.find((r) => r.id === 'b').saldo, 'a en b: gelijke punten en saldo');
ok(ps.volgorde.indexOf('a') < ps.volgorde.indexOf('b'), 'onderling: a boven b (a won van b)');
tiebreakersZetten(st, ['gemiddelde']);
ok(gelijkLijst(tiebreakersVan(st), ['gemiddelde']), 'tiebreakers instelbaar');
ok(st.pools[0].ranking.length === 0, 'zonder gemiddelden: onbesliste gelijke stand → geen automatische eindstand');
ok(pouleStand(st.pools[0], ['gemiddelde']).gelijk.length > 0, '…de gelijke groep wordt gemeld');
tiebreakersZetten(st, ['saldo', 'onderling']);
ok(st.pools[0].rankingBron === 'auto' && st.pools[0].ranking.length === 4, 'terug naar saldo + onderling: eindstand weer automatisch');

console.log('Gemiddelde als tiebreaker');
st = stand(['a', 'b', 'c']);
speelTussen(st, 'a', 'b', 'a', 2, 1, { a: 50, b: 40 });
speelTussen(st, 'b', 'c', 'b', 2, 1, { b: 40, c: 60 });
speelTussen(st, 'c', 'a', 'c', 2, 1, { c: 60, a: 50 });
ps = pouleStand(st.pools[0], ['gemiddelde']);
ok(gelijkLijst(ps.volgorde, ['c', 'a', 'b']) && ps.rijen[0].gemiddelde === 60, 'gemiddelde: c (60), a (50), b (40)');

console.log('Handmatig wint altijd');
st = stand(['a', 'b', 'c']);
speelTussen(st, 'a', 'b', 'a'); speelTussen(st, 'b', 'c', 'b');
plaatsTikkenHandmatig(st, 0, 'c');
ok(st.pools[0].rankingBron === 'handmatig', 'aantikken aan de tafel: handmatig');
speelTussen(st, 'a', 'c', 'a');
ok(st.pools[0].ranking[0] === 'c' && st.pools[0].ranking.length === 1, 'laatste uitslag overschrijft de handmatige keuze niet');
ok(pouleAutoStand(st, 0, true) && gelijkLijst(st.pools[0].ranking, ['a', 'b', 'c']) && st.pools[0].rankingBron === 'auto', '"automatische stand gebruiken" zet hem terug');

console.log('Bordweergave in de poulefase');
st = stand(['a', 'b', 'c', 'd']);
let bw = bordWeergave(st, 1, 501, { poule: { start: 301 } });
ok(bw.soort === 'poules' && bw.huidig?.sleutel === 'P:A:1', 'bord 1: poulewedstrijd 1 is aan de beurt');
ok(bw.huidig.format.start === 301 && bw.huidig.format.legs === 3 && bw.huidig.ronde === 'Poule A · wedstrijd 1 van 6', 'format van de poulefase en "Poule A · wedstrijd 1 van 6"');
ok(bw.huidig.teller?.id === pouleWedstrijden(st.pools[0])[0].teller, 'teller uit het poule-schema');
speel(st, 1, pouleWedstrijden(st.pools[0])[0].a, 2, 1);
bw = bordWeergave(st, 1);
ok(bw.huidig.sleutel === 'P:A:2' && bw.poules[0].schema[0].uitslag === '2–1' && bw.poules[0].schema[0].winnaar, 'na de uitslag: wedstrijd 2; schema toont 2–1 en de winnaar');
ok(bordWeergave(st, 2).soort === 'poules' && bordWeergave(st, 2).huidig === null, 'bord 2 zonder poule: niets te spelen');
// de tafel maakt uitslag 1 ongedaan terwijl wedstrijd 2 al bezig is: wedstrijd 2 blijft staan
delete st.pools[0].uitslagen['1'];
ok(bordWeergave(st, 1).huidig.sleutel === 'P:A:1', 'zonder lopende wedstrijd: de eerste open wedstrijd (1)');
ok(bordWeergave(st, 1, 501, null, 'P:A:2').huidig.sleutel === 'P:A:2', 'wedstrijd 2 al begonnen: die blijft staan');
ok(bordWeergave(st, 1, 501, null, 'P:B:9').huidig.sleutel === 'P:A:1', 'onbekende lopende wedstrijd: gewoon de eerste open');
speel(st, 2, pouleWedstrijden(st.pools[0])[1].a, 2, 0);
ok(bordWeergave(st, 1, 501, null, 'P:A:2').huidig.sleutel === 'P:A:1', 'wedstrijd 2 gespeeld: wedstrijd 1 komt terug');
speel(st, 1, pouleWedstrijden(st.pools[0])[0].a, 2, 1);
st.pools[0].ranking = ['a', 'b', 'c', 'd'];
ok(bordWeergave(st, 1).huidig === null, 'eindstand al aangetikt: niets meer te spelen');
ok(uitslagTekst({ a: 'a', b: 'b', w: 'b', la: 1, lb: 2 }, 'b') === '2–1', 'uitslagtekst vanuit een speler');
ok(uitslagTekst({ a: 'a', b: 'b', w: 'a', la: 5, lb: 2, sa: 2, sb: 1 }) === '2–1', 'met sets: de sets');

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
