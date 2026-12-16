// v2 fase 7: statistieken per wedstrijd, per speler en per team (pure logica).
// Gebruik: node tests/wedstrijdstatistieken.test.mjs
import { x01Toestand, nieuweBeurt } from '../packages/dartlogica/src/x01.ts';
import { wedstrijdRegels, totaal, ranglijst, statTekst } from '../packages/dartlogica/src/statistieken.ts';

let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const F = (x = {}) => ({ start: 501, in: 'single', uit: 'double', legs: 3, sets: 1, ...x });
let n = 0;
const id = () => 'b' + (++n);
function speel(inv, scores) {
  for (const s of scores) {
    const t = x01Toestand(inv);
    const [score, darts, dubbel] = Array.isArray(s) ? s : [s, undefined, undefined];
    const nb = nieuweBeurt(t, score, { darts, dubbel });
    if (!nb) throw new Error('geen beurt mogelijk');
    inv.beurten.push({ id: id(), ...nb });
  }
  return x01Toestand(inv);
}
const regel = (rs, d, p = d) => rs.find((r) => r.deelnemer === d && r.persoon === p);

console.log('Enkel: 501, best of 3');
const inv = { format: F(), a: { id: 'A', leden: ['A'] }, b: { id: 'B', leden: ['B'] }, begint: 'A', legStarts: [], beurten: [] };
// leg 1 (A begint): A 100 140 180 81 (2 darts, 1 op dubbel); B 60 45 26
speel(inv, [100, 60, 140, 45, 180, 26, [81, 2, 1]]);
// leg 2 (B begint): B 180 180 141 (9-darter); A 0 0
speel(inv, [180, 0, 180, 0, [141, 3, 1]]);
// leg 3 (A begint): A 180 180 100 (op 141: 0 op dubbel) 41 (2 darts, 2 op dubbel); B 0 0 0
const t = speel(inv, [180, 0, 180, 0, [100, undefined, 0], 0, [41, 2, 2]]);
ok(t.klaar && t.winnaar === 'A', 'A wint 2–1');
const rs = wedstrijdRegels(t, inv.format, { A: ['A'], B: ['B'] });
ok(rs.length === 2 && rs.every((r) => r.persoon === r.deelnemer), 'enkel: één regel per speler (persoon = deelnemer)');
const A = regel(rs, 'A'), B = regel(rs, 'B');
ok(A.punten === 1002 && A.darts === 28, 'A: 1002 punten in 28 darts');
ok(B.punten === 632 && B.darts === 27, 'B: 632 punten in 27 darts');
ok(A.first9_punten === 880 && A.first9_darts === 24, 'A first 9: 420 + 0 + 460 in 9 + 6 + 9 darts');
ok(A.n180 === 3 && A.n140 === 1 && A.n100 === 2, 'A: 3× 180, 1× 140+, 2× 100+');
ok(B.n180 === 2 && B.n140 === 1 && B.n100 === 0, 'B: 2× 180, 141 telt als 140+');
ok(A.hoogste_finish === 81 && B.hoogste_finish === 141, 'hoogste finish: 81 en 141');
ok(A.checkouts === 2 && A.darts_op_dubbel === 3, 'A: 2 checkouts, 3 darts op dubbel (1 + 0 + 2)');
ok(B.checkouts === 1 && B.darts_op_dubbel === 1, 'B: 1 checkout, 1 dart op dubbel');
ok(A.kortste_leg === 11 && B.kortste_leg === 9 && A.legs_gewonnen === 2 && B.legs_gewonnen === 1, 'kortste leg: A 11, B 9 darts; legs 2–1');
ok(A.punten / A.darts * 3 - t.stats.A.gemiddelde < 0.01, 'gemiddelde gelijk aan de reducer (' + t.stats.A.gemiddelde + ')');

const TA = totaal([A]), TB = totaal([B]);
ok(TA.gemiddelde === 107.36 && TA.first9 === 110, 'A: gemiddelde 107,36, first 9 110');
ok(TA.checkoutPct === 66.67 && TB.checkoutPct === 100, 'checkout-%: A 66,67%, B 100%');
ok(TB.gemiddelde === 70.22 && TB.kortsteLeg === 9, 'B: gemiddelde 70,22, kortste leg 9');
ok(statTekst(TA.gemiddelde, 'gem') === '107,36' && statTekst(TA.checkoutPct, 'pct') === '66,7%' && statTekst(null) === '–', 'weergave: 107,36 · 66,7% · –');

console.log('Bust en geen dubbelkans');
const inv2 = { format: F({ start: 301, legs: 1 }), a: { id: 'A', leden: ['A'] }, b: { id: 'B', leden: ['B'] }, begint: 'A', legStarts: [], beurten: [] };
// A 180 (121), B 0, A 140 bust (op 121: 1 op dubbel), B 0, A 121 (3 darts, 1)
const t2 = speel(inv2, [180, 0, [140, undefined, 1], 0, [121, 3, 1]]);
const A2 = regel(wedstrijdRegels(t2, inv2.format, { A: ['A'], B: ['B'] }), 'A');
ok(A2.punten === 301 && A2.darts === 9 && A2.n140 === 0, 'bust: 0 punten, wel 3 darts, telt niet als 140+');
ok(A2.darts_op_dubbel === 2 && A2.checkouts === 1, 'darts op dubbel bij de bust tellen mee (1 + 1)');
const B2 = regel(wedstrijdRegels(t2, inv2.format, { A: ['A'], B: ['B'] }), 'B');
ok(B2.darts_op_dubbel === 0 && totaal([B2]).checkoutPct === null && B2.kortste_leg === null, 'geen dubbelkans: checkout-% leeg (geen 0%), geen kortste leg');

console.log('Koppels: per team en per speler');
const K = { format: F({ start: 301, legs: 1 }), a: { id: 'KA', leden: ['a1', 'a2'] }, b: { id: 'KB', leden: ['b1', 'b2'] }, begint: 'KA', legStarts: [{ set: 1, leg: 1, startspelers: { KA: 'a1', KB: 'b2' } }], beurten: [] };
// a1 100, b2 60, a2 140, b1 45, a1 41 (2 darts, 1 op dubbel) → leg: KA in 8 darts... a1 100, a2 140 (rest 61), b's, a1 61 uit
const tk = speel(K, [100, 60, 140, 45, [61, 2, 1]]);
ok(tk.klaar && tk.winnaar === 'KA', 'KA wint');
const rk = wedstrijdRegels(tk, K.format, { KA: ['a1', 'a2'], KB: ['b1', 'b2'] });
ok(rk.length === 6, 'koppels: per team een teamregel en twee spelersregels');
const team = regel(rk, 'KA', null), a1 = regel(rk, 'KA', 'a1'), a2 = regel(rk, 'KA', 'a2');
ok(team.punten === 301 && team.darts === 8 && team.kortste_leg === 8 && team.legs_gewonnen === 1, 'team KA: 301 in 8 darts, kortste leg 8');
ok(a1.punten === 161 && a1.darts === 5 && a1.hoogste_finish === 61 && a1.checkouts === 1, 'a1: 100 + 61 (uitgegooid)');
ok(a2.punten === 140 && a2.darts === 3 && a2.n140 === 1, 'a2: 140');
ok(a1.kortste_leg === null && a1.legs_gewonnen === 0, 'kortste leg alleen op de teamregel');
ok(team.first9_punten === 301 && a1.first9_punten === 161, 'first 9 per team (eerste 3 teambeurten) en per speler');
ok(regel(rk, 'KB', 'b1').punten === 45 && regel(rk, 'KB', 'b2').punten === 60, 'KB: b2 60, b1 45');

console.log('Ranglijsten');
const alle = [
  ...rs.map((r) => ({ ...r, wedstrijd_id: 'w1' })),
  ...wedstrijdRegels(t2, inv2.format, { A: ['A'], B: ['B'] }).map((r) => ({ ...r, wedstrijd_id: 'w2' })),
  ...rk.map((r) => ({ ...r, wedstrijd_id: 'w3' })),
];
const gem = ranglijst(alle, 'gemiddelde');
ok(gem[0].id === 'a2' && gem[1].id === 'A' && gem[1].totaal.wedstrijden === 2 && gem[1].totaal.gemiddelde === 105.65, 'gemiddelde: a2 (140) bovenaan, dan A over 2 wedstrijden (105,65)');
ok(gem.every((x) => !['KA', 'KB'].includes(x.id)) && gem.some((x) => x.id === 'a1'), 'spelers: geen teamregels, wel koppelspelers');
const kort = ranglijst(alle, 'kortsteLeg');
ok(kort[0].id === 'A' && kort[1].id === 'B' && kort[1].totaal.kortsteLeg === 9 && kort.every((x) => x.id !== 'a1'), 'kortste leg: laagste eerst (A en B 9; gelijk → hoogste gemiddelde), zonder koppelspelers');
const n180 = ranglijst(alle, 'n180');
ok(n180[0].id === 'A' && n180[0].totaal.n180 === 4 && n180.every((x) => x.totaal.n180 > 0), "180's: A 4×, alleen wie er een gooide");
const teams = ranglijst(alle, 'gemiddelde', 'teams');
ok(teams.length === 2 && teams[0].id === 'KA', 'teams: alleen teamregels, KA bovenaan');
const co = ranglijst(alle, 'checkoutPct');
ok(co.every((x) => x.totaal.checkoutPct != null), 'checkout-%: wie nooit op een dubbel gooide staat er niet in');

console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
