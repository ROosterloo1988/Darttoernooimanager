// v2 fase 4: X01-scoren (pure logica). Gebruik: node tests/x01.test.mjs
import {
  x01Toestand, nieuweBeurt, laatsteOngedaan, corrigeer, beoordeel, checkoutAdvies, minDarts, kanUit,
  isMogelijkeScore, vraagDubbel, legsNodig,
} from '../packages/dartlogica/src/x01.ts';

let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const F = (x = {}) => ({ start: 501, in: 'single', uit: 'double', legs: 3, sets: 1, ...x });
let n = 0;
const id = () => 'b' + (++n);

/** Speelt scores achter elkaar via nieuweBeurt (zoals de tablet). Finish: [score, darts, dubbel]. */
function speel(inv, scores) {
  for (const s of scores) {
    const t = x01Toestand(inv);
    const [score, darts, dubbel] = Array.isArray(s) ? s : [s, undefined, undefined];
    const nb = nieuweBeurt(t, score, { darts, dubbel });
    if (!nb) throw new Error('geen beurt mogelijk: ' + JSON.stringify(t.nodig ?? t.fouten));
    inv.beurten.push({ id: id(), ...nb });
  }
  return x01Toestand(inv);
}
const enkel = (x = {}) => ({ format: F(x), a: { id: 'A', leden: ['A'] }, b: { id: 'B', leden: ['B'] }, begint: 'A', legStarts: [], beurten: [] });

console.log('Dartbord');
ok([163, 166, 169, 172, 173, 175, 176, 178, 179].every((s) => !isMogelijkeScore(s)), 'onmogelijke scores: 163, 166, 169, 172, 173, 175, 176, 178, 179');
ok([0, 1, 26, 41, 45, 60, 81, 85, 100, 140, 171, 174, 177, 180].every(isMogelijkeScore), 'mogelijke scores (snelknoppen, 171, 174, 177, 180)');
ok(!isMogelijkeScore(181), '181 kan niet');
ok([159, 162, 163, 165, 166, 168, 169].every((r) => !kanUit(r, 'double')) && kanUit(170, 'double') && kanUit(167, 'double') && kanUit(160, 'double'), 'geen finish (double out): 159, 162, 163, 165, 166, 168, 169; wel 170/167/160');
ok(!kanUit(171, 'double') && !kanUit(1, 'double') && kanUit(2, 'double'), 'double out: niet 171 of 1, wel 2');
ok(kanUit(180, 'master') && kanUit(171, 'master') && !kanUit(1, 'master'), 'master out: 180 en 171 kunnen (triple), 1 niet');
ok(kanUit(1, 'single') && kanUit(180, 'single') && !kanUit(179, 'single'), 'single out: 1 en 180 wel, 179 niet');
ok(checkoutAdvies(170, 'double') === 'T20 T20 Bull', '170: T20 T20 Bull');
ok(checkoutAdvies(100, 'double') === 'T20 D20', '100: T20 D20');
ok(checkoutAdvies(40, 'double') === 'D20' && checkoutAdvies(32, 'double') === 'D16', '40: D20, 32: D16');
ok(checkoutAdvies(169, 'double') === null, '169: geen advies');
ok(minDarts(50, 'double') === 1 && minDarts(101, 'double') === 2 && minDarts(110, 'double') === 2 && minDarts(160, 'double') === 3, 'minimaal aantal darts: 50→1, 101→2, 110→2, 160→3');

console.log('Bust en uitgooien');
ok(beoordeel(32, 40, F()).bust, 'meer dan de rest: bust');
ok(beoordeel(32, 31, F()).bust, 'rest 1 bij double out: bust');
ok(!beoordeel(32, 31, F({ uit: 'single' })).bust, 'rest 1 bij single out: geen bust');
ok(beoordeel(32, 32, F()).uit, 'precies de rest: uit');
ok(beoordeel(168, 168, F()).fout?.includes('niet in één beurt'), '168 uitgooien: geweigerd');
ok(beoordeel(501, 179, F()).fout?.includes('kan niet met drie darts'), '179: geweigerd');
ok(beoordeel(501, 181, F()).fout != null, '181: geweigerd');
ok(vraagDubbel(170, F()) && !vraagDubbel(171, F()) && !vraagDubbel(169, F()) && !vraagDubbel(40, F({ uit: 'single' })), 'darts op dubbel alleen gevraagd als uitgooien kon');

console.log('Een leg en een wedstrijd (enkel, best of 3)');
let inv = enkel();
let t = x01Toestand({ ...inv, begint: null });
ok(t.nodig === 'begint' && !t.aan, 'eerst kiezen wie begint (bull-up of keuze)');
t = x01Toestand(inv);
ok(t.aan.deelnemer === 'A' && t.aan.persoon === 'A' && t.aan.rest.A === 501, 'A begint, 501 rest');
t = speel(inv, [180, 100, 180, 60, [141, 3, 1]]);
ok(t.legsGewonnen.A === 1 && t.legs[0].winnaar === 'A' && t.legs[0].darts.A === 9, '9-darter: A wint de leg in 9 darts');
ok(t.aan.deelnemer === 'B' && t.aan.leg === 2 && t.aan.rest.A === 501, 'leg 2: B begint (wisselend), weer 501');
t = speel(inv, [100, 100, 100, 100, 100, 100, 100, 100, [101, 2, 1]]);
ok(t.legsGewonnen.B === 1 && t.legs[1].darts.B === 14, 'B wint leg 2 (14 darts)');
ok(t.aan.deelnemer === 'A' && t.aan.leg === 3, 'leg 3: A begint');
t = speel(inv, [140, 140, 140, 140, 140, 41, [81, 3, 2]]);
ok(t.klaar && t.winnaar === 'A' && t.legsGewonnen.A === 2 && t.legsGewonnen.B === 1 && !t.aan, 'A wint 2–1, wedstrijd klaar');
ok(t.stats.A.gemiddelde > 90 && t.stats.A.hoogsteFinish === 141 && t.stats.A.n180 === 2 && t.stats.A.checkouts === 2, 'statistiek: gemiddelde, hoogste finish 141, 2× 180, 2 checkouts');
ok(nieuweBeurt(t, 60) === null, 'na het einde kan er niet meer gegooid worden');

console.log('Bust');
inv = enkel({ start: 101 });
t = speel(inv, [60, 0, 40]);     // A 41 → B → A gooit 40: rest 1 = bust
ok(t.legs[0].beurten[2].bust && t.aan.rest.A === 41, 'rest 1: bust, rest blijft 41');
t = speel(inv, [0, 50]);         // A gooit 50 op 41: bust
ok(t.legs[0].beurten[4].bust && t.aan.rest.A === 41, 'te veel: bust');
ok(t.stats.A.darts === 9 && t.stats.A.punten === 60, 'bust telt 3 darts en 0 punten');

console.log('Uitgooien met darts en darts op dubbel');
inv = enkel({ start: 101, legs: 1 });
t = speel(inv, [[61, undefined, 0], 0, [40, 1, 1]]);
ok(t.klaar && t.legs[0].darts.A === 4 && t.stats.A.dartsOpDubbel === 1 && t.stats.A.checkouts === 1, 'finish in 1 dart; 101 was ook uitgooibaar maar 0 op dubbel');
inv = enkel({ start: 101, legs: 1 });
inv.beurten.push({ id: id(), set: 1, leg: 1, nr: 0, deelnemer: 'A', persoon: 'A', score: 101, darts: 1 });
t = x01Toestand(inv);
ok(t.fouten[0]?.includes('kan niet met 1 dart'), '101 uitgooien met 1 dart: fout');

console.log('Ongedaan maken, ook over een leg heen');
inv = enkel({ start: 101, legs: 3 });
t = speel(inv, [60, 0, [41, 2, 1]]);
ok(t.legsGewonnen.A === 1 && t.aan.leg === 2, 'leg 1 gewonnen');
inv.beurten = laatsteOngedaan(inv.beurten);
t = x01Toestand(inv);
ok(t.legsGewonnen.A === 0 && t.aan.leg === 1 && t.aan.deelnemer === 'A' && t.aan.rest.A === 41, 'ongedaan: terug in leg 1, A op 41');
ok(inv.beurten.filter((x) => x.ongedaan).length === 1, 'de beurt blijft bewaard als "ongedaan" (voor de server)');
t = speel(inv, [[41, 3, 3]]);
ok(t.legsGewonnen.A === 1 && t.legs[0].beurten.length === 3, 'opnieuw gegooid: weer gewonnen');

console.log('Corrigeren');
inv = enkel({ start: 301, legs: 3 });
t = speel(inv, [100, 60, 100, 60]);
const tweede = inv.beurten.find((x) => x.nr === 2);
let c = corrigeer(inv, tweede.id, 140);
ok(Array.isArray(c) && x01Toestand({ ...inv, beurten: c }).aan.rest.A === 61, 'beurt achteraf van 100 naar 140: rest 61');
inv = enkel({ start: 101, legs: 3 });
t = speel(inv, [60, 0, [41, 2, 1], 26]);
c = corrigeer(inv, inv.beurten[2].id, 40);
ok(typeof c === 'string' && c.includes('past niet'), 'correctie die de leg niet meer laat eindigen wordt geweigerd');

console.log('Sets');
inv = enkel({ start: 101, legs: 3, sets: 3 });
const leg = (winA) => (winA ? [60, 0, [41, 3, 1]] : [0, 60, 0, [41, 3, 1]]);
// A begint leg 1, daarna wisselend: leg 2 B, leg 3 A ...
t = speel(inv, [...leg(true)]);              // set 1 leg 1 (A begint): A
t = speel(inv, [60, 0, [41, 3, 1]]);         // leg 2 (B begint): B
ok(t.legsGewonnen.A === 1 && t.legsGewonnen.B === 1 && t.aan.set === 1 && t.aan.leg === 3, 'set 1: 1–1, leg 3');
t = speel(inv, [60, 0, [41, 3, 1]]);         // leg 3 (A begint): A wint set 1
ok(t.setsGewonnen.A === 1 && t.aan.set === 2 && t.aan.leg === 1 && t.legsGewonnen.A === 0, 'A wint set 1; set 2 begint bij 0–0');
ok(t.aan.deelnemer === 'B', 'starter wisselt per leg door (set 2, leg 1: B)');
t = speel(inv, [60, 0, [41, 3, 1], 60, 0, [41, 3, 1]]);   // B, A
t = speel(inv, [60, 0, [41, 3, 1]]);
ok(t.klaar !== undefined, 'set 2 gespeeld');
ok((t.setsGewonnen.A + t.setsGewonnen.B) === 2, 'twee sets gespeeld');
ok(t.klaar === (t.setsGewonnen.A === 2 || t.setsGewonnen.B === 2), 'klaar bij 2 gewonnen sets (best of 3)');
ok(legsNodig(F({ legs: 5 })) === 3 && legsNodig(F({ legs: 1 })) === 1, 'best of 5 legs: 3 nodig; best of 1: 1');

console.log('Koppels: werpvolgorde A1, B1, A2, B2');
const K = () => ({ format: F({ start: 301, legs: 3 }), a: { id: 'KA', leden: ['a1', 'a2'] }, b: { id: 'KB', leden: ['b1', 'b2'] }, begint: 'KB', legStarts: [], beurten: [] });
inv = K();
t = x01Toestand(inv);
ok(t.nodig === 'startspelers' && !t.aan, 'eerst kiezen wie er per koppel begint');
ok(x01Toestand({ ...inv, legStarts: [{ set: 1, leg: 1, startspelers: {} }] }).nodig === 'startspelers', 'lege keuze (zoals de server die bewaart) telt niet');
ok(x01Toestand({ ...inv, legStarts: [{ set: 1, leg: 1, startspelers: { KA: 'a1', KB: 'x9' } }] }).nodig === 'startspelers', 'keuze met een vreemde speler telt niet');
inv.legStarts.push({ set: 1, leg: 1, startspelers: { KA: 'a2', KB: 'b1' } });
t = x01Toestand(inv);
ok(t.aan.deelnemer === 'KB' && t.aan.persoon === 'b1', 'KB begint met b1');
const volgorde = [];
for (let i = 0; i < 4; i++) { t = x01Toestand(inv); volgorde.push(t.aan.persoon); speel(inv, [45]); }
ok(volgorde.join(',') === 'b1,a2,b2,a1', 'volgorde: b1, a2, b2, a1 (A1, B1, A2, B2)');
t = speel(inv, [45, 45, 45, 45, 26, 26, 26, 26, 26]);
ok(t.aan.rest.KB === 301 - 4 * 45 - 3 * 26 && t.aan.rest.KA === 301 - 4 * 45 - 2 * 26, 'rest per team');
ok(t.stats.b1.darts > 0 && t.stats.b2.darts > 0 && t.stats.KB.darts === t.stats.b1.darts + t.stats.b2.darts, 'statistiek per speler en per team');
const fout = { ...inv, beurten: inv.beurten.map((x, i) => (i === 0 ? { ...x, persoon: 'b2' } : x)) };
ok(x01Toestand(fout).fouten[0]?.includes('verkeerde speler van het koppel'), 'verkeerde speler van het koppel wordt herkend');
// leg uitspelen: KB is aan de beurt
t = x01Toestand(inv);
const winnaarLeg1 = t.aan.deelnemer;
t = speel(inv, [[t.aan.rest[t.aan.deelnemer] <= 170 && kanUit(t.aan.rest[t.aan.deelnemer], 'double') ? t.aan.rest[t.aan.deelnemer] : 0, 3, 1]]);
if (t.legs[0].winnaar) {
  ok(t.legs[0].winnaar === winnaarLeg1 && t.nodig === 'startspelers', 'leg 2: opnieuw kiezen wie begint (tablet onthoudt de vorige keuze)');
  inv.legStarts.push({ set: 1, leg: 2, startspelers: { KA: 'a2', KB: 'b1' } });
  t = x01Toestand(inv);
  ok(t.aan.deelnemer === 'KA' && t.aan.persoon === 'a2', 'leg 2 begint bij het andere koppel (KA, a2)');
} else ok(false, 'leg 1 had uitgegooid moeten worden');

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
