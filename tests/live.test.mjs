// v2 fase 8: live meekijken (pure logica): de korte stand per bord, berichten verwerken en bundelen.
// Gebruik: node tests/live.test.mjs
import { x01Toestand, nieuweBeurt } from '../packages/dartlogica/src/x01.ts';
import { liveBord, liveToestand, bordBijwerken, bordenUit, bundel, beurtTekst, rondeLabel, formatKort, ledenUitStand } from '../packages/dartlogica/src/live.ts';
import { nieuweStand, normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve } from '../packages/dartlogica/src/index.ts';

let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const F = (x = {}) => ({ start: 501, in: 'single', uit: 'double', legs: 3, sets: 1, ...x });
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

function wedstrijd(scores, extra = {}) {
  const w = { id: 'w1', bord: 2, sleutel: 'W:1:0', a: 'A', b: 'B', format: F(), begint: 'A', status: 'bezig', winnaar: null, legs: [], beurten: [], ...extra };
  for (const s of scores) {
    const t = liveToestand(w);
    const [score, darts, dubbel] = Array.isArray(s) ? s : [s];
    const nb = nieuweBeurt(t, score, { darts, dubbel });
    if (!nb) throw new Error('geen beurt');
    const { id, ...rest } = { id: 'x', ...nb };
    w.beurten.push(rest);
  }
  return w;
}

console.log('liveBord: korte stand');
let w = wedstrijd([100, 60, 140, 45]);
let b = liveBord(w, liveToestand(w), 1000);
ok(b.rest.A === 261 && b.rest.B === 396, 'rest 261 / 396');
ok(b.aan === 'A' && b.gooier === 'A', 'A gooit');
ok(b.laatste.score === 45 && b.laatste.deelnemer === 'B' && !b.laatste.bust, 'laatste beurt: 45 van B');
ok(b.legs.A === 0 && b.leg === 1 && b.set === 1 && b.begonnen && b.t === 1000, 'leg 1, nog geen legs, tijdstip meegegeven');
ok(Math.round(b.gem.A) === 120 && Math.round(b.gem.B) === 53, 'gemiddelden 120 en 52,5');
ok(JSON.stringify(b).length < 700, 'klein bericht (' + JSON.stringify(b).length + ' bytes)');
w = wedstrijd([100, 60, 140, 45, 180, 26, [81, 2, 1]]);
b = liveBord(w, liveToestand(w));
ok(b.legs.A === 1 && b.leg === 2 && b.rest.A === 501 && b.rest.B === 501 && b.aan === 'B', 'leg uit: 1–0, leg 2, B begint, rest weer 501');
ok(b.laatste.uit && beurtTekst(b.laatste) === 'Uit 81' && b.n180.A === 1, '"Uit 81", 180 geteld');
w = wedstrijd([100, 60, 140, 45, 180, 26, [81, 2, 1], 0, 180, 0, 180, 0, [141, 3, 1]]);
b = liveBord(w, liveToestand(w));
ok(b.status === 'uitgespeeld' && b.winnaar === 'A' && b.aan === null, 'uitgespeeld: winnaar A, niemand aan de beurt');
ok(b.rest.A === 0 && b.rest.B === 501, 'rest van de laatste leg');
const bust = wedstrijd([180, 0, 180, 0, [180, 3, 0]]);
ok(beurtTekst(liveBord(bust, liveToestand(bust)).laatste) === 'Bust', 'bust');
const leeg = { id: 'w9', bord: 3, sleutel: 'P:A:1', a: 'C', b: 'D', format: F({ start: 301 }), begint: null, status: 'klaar', winnaar: null, legs: [], beurten: [] };
b = liveBord(leeg, liveToestand(leeg));
ok(!b.begonnen && b.rest.C === 301 && b.laatste === null && b.aan === null, 'nog niet begonnen: 301, geen laatste beurt');

console.log('Koppels: wie gooit');
const kop = { id: 'k1', bord: 1, sleutel: 'W:0:0', a: 'T1', b: 'T2', format: F(), begint: 'T1', status: 'bezig', winnaar: null,
  legs: [{ set: 1, leg: 1, startspelers: { T1: 'p1', T2: 'p3' } }], beurten: [] };
const leden = { T1: ['p1', 'p2'], T2: ['p3', 'p4'] };
let t = liveToestand(kop, leden);
ok(t.aan?.persoon === 'p1', 'p1 begint');
kop.beurten.push({ set: 1, leg: 1, nr: 0, deelnemer: 'T1', persoon: 'p1', score: 60 }, { set: 1, leg: 1, nr: 1, deelnemer: 'T2', persoon: 'p3', score: 41 });
b = liveBord(kop, liveToestand(kop, leden));
ok(b.aan === 'T1' && b.gooier === 'p2', 'daarna gooit p2 voor T1');
ok(JSON.stringify(ledenUitStand({ players: [{ id: 'T1', name: 'x', leden: ['p1', 'p2'] }, { id: 'S', name: 'y' }] })) === '{"T1":["p1","p2"]}', 'leden uit de stand (alleen koppels)');

console.log('bordBijwerken');
const mk = (id, bord, t, extra = {}) => ({ ...liveBord(wedstrijd([], { id, bord }), liveToestand(wedstrijd([], { id, bord })), t), ...extra });
let lijst = [];
lijst = bordBijwerken(lijst, mk('w3', 3, 10));
lijst = bordBijwerken(lijst, mk('w1', 1, 10));
lijst = bordBijwerken(lijst, mk('w2', 2, 10));
ok(lijst.map((x) => x.bord).join() === '1,2,3', 'op bordnummer gesorteerd');
lijst = bordBijwerken(lijst, mk('w2', 2, 20, { rest: { A: 1, B: 2 } }));
ok(lijst.find((x) => x.id === 'w2').rest.A === 1 && lijst.length === 3, 'nieuwer bericht vervangt');
lijst = bordBijwerken(lijst, mk('w2', 2, 15, { rest: { A: 9, B: 9 } }));
ok(lijst.find((x) => x.id === 'w2').rest.A === 1, 'ouder bericht genegeerd');
lijst = bordBijwerken(lijst, mk('w2', 2, 25, { status: 'bevestigd' }));
ok(lijst.length === 2 && !lijst.some((x) => x.id === 'w2'), 'bevestigd: verdwijnt');
lijst = bordBijwerken(lijst, mk('w4', 3, 30));
ok(lijst.length === 2 && lijst.find((x) => x.bord === 3).id === 'w4', 'nieuwe wedstrijd op bord 3 vervangt de oude');
lijst = bordBijwerken(lijst, mk('w3', 3, 12));
ok(lijst.find((x) => x.bord === 3).id === 'w4', 'laat bericht van de oude wedstrijd op bord 3: genegeerd');
lijst = bordBijwerken(lijst, mk('w5', 4, 40, { status: 'geannuleerd' }));
ok(lijst.length === 2, 'geannuleerd en onbekend: niet toegevoegd');
const opgehaald = bordenUit([wedstrijd([100]), wedstrijd([], { id: 'w7', bord: 1 })]);
ok(opgehaald.length === 2 && opgehaald.every((x) => x.t === 0) && opgehaald[0].bord === 1, 'bordenUit: t = 0, gesorteerd');
ok(bordBijwerken(opgehaald, mk('w1', 2, 1)).find((x) => x.id === 'w1').rest.A === 501, 'elk bericht is nieuwer dan het opgehaalde');
ok(bordenUit([{ kapot: true }]).length === 0, 'onleesbare wedstrijd overgeslagen');

console.log('rondeLabel en formatKort');
const st = normaliseer(nieuweStand('Test'));
for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) st.players.push({ id: n, name: n.toUpperCase() });
poulesLoten(st, [4, 4], () => 0.4); st.phase = 'poolplay';
for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
st.settings.wCount = 2; st.settings.lCount = 0; koGenerate(st, () => 0.3); st.phase = 'knockout';
const eerste = koResolve(st).list.find((d) => d.br === 'W' && !d.bye);
ok(rondeLabel(st, 'P:B:3') === 'Poule B', 'poule');
ok(rondeLabel(st, eerste.id).startsWith('Winnaarsronde – '), 'knock-out: ' + rondeLabel(st, eerste.id));
ok(rondeLabel(null, 'W:0:0') === '' && rondeLabel(st, 'X:9:9') === '', 'onbekend: leeg');
ok(formatKort(F()) === '501 · best of 3' && formatKort(F({ sets: 3 })) === '501 · best of 3 sets', 'formaat kort');

console.log('bundel');
const gestuurd = [];
const stuur = bundel(200, (k, v) => gestuurd.push([k, v, Date.now()]));
const t0 = Date.now();
stuur('w1', 1);
ok(gestuurd.length === 1 && gestuurd[0][1] === 1, 'eerste meteen (leading)');
for (let i = 2; i <= 10; i++) { stuur('w1', i); await wacht(15); }
stuur('w2', 'a');
ok(gestuurd.filter((x) => x[0] === 'w2').length === 1, 'andere sleutel: eigen interval');
await wacht(260);
const w1 = gestuurd.filter((x) => x[0] === 'w1');
ok(w1.length === 2 && w1[1][1] === 10, 'binnen het interval: één nabericht met de laatste waarde (trailing)');
ok(w1[1][2] - w1[0][2] >= 190, 'nabericht pas na het interval (' + (w1[1][2] - w1[0][2]) + ' ms)');
await wacht(220);
stuur('w1', 11);
ok(gestuurd.filter((x) => x[0] === 'w1').length === 3, 'na een stille periode weer meteen');
// 100 berichten in 1 s → hooguit ~6 (1 per 200 ms)
const n0 = gestuurd.length;
for (let i = 0; i < 100; i++) { stuur('w3', i); await wacht(10); }
await wacht(250);
const w3 = gestuurd.slice(n0).filter((x) => x[0] === 'w3');
ok(w3.length <= 8 && w3[w3.length - 1][1] === 99, `100 berichten in ~${Date.now() - t0 > 0 ? '1' : '?'} s → ${w3.length} verstuurd, laatste = 99`);

console.log(`\n${checks - fouten}/${checks} geslaagd${fouten ? `, ${fouten} fout` : ''}`);
process.exit(fouten ? 1 : 0);
