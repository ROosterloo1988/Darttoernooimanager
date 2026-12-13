// Vergelijkt de gedeelde toernooilogica (packages/dartlogica) met de logica in de offline app
// (offline/darttoernooi.html). Beide krijgen dezelfde invoer en dezelfde "toevallige" getallen;
// na elke stap moet de stand exact gelijk zijn. Daarnaast de eindresultaten voor de historie.
// Gebruik: node tests/dartlogica.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as N from "../packages/dartlogica/src/index.ts";
import { maakAfdrukken } from "../packages/dartlogica/src/afdrukken.ts";

const hier = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(hier, "..", "offline", "darttoernooi.html"), "utf8");
const code = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext("Date.now = () => 0;" + code, ctx);
const O = ctx.DartLogic;
Date.now = () => 0; // tijdslimieten uitschakelen zodat beide versies deterministisch zijn

let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (!c) { fouten++; if (fouten < 30) console.log("  FOUT: " + msg); } }
const json = (x) => JSON.stringify(x);
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const kopie = (x) => JSON.parse(JSON.stringify(x));

// ---------- 1. losse functies ----------
for (let n = 2; n <= 12; n++) {
  const ids = Array.from({ length: n }, (_, i) => "x" + i);
  ok(json(N.poolSchedule(ids)) === json(O.poolSchedule(ids)), `poolSchedule(${n})`);
}
for (const n of [4, 5, 8, 13, 17, 24, 31, 37, 48, 64]) for (const B of [1, 2, 4, 6, 9]) for (const [w, l] of [[2, 2], [1, 1], [2, -1], [3, 0], [4, 4]]) {
  ok(json(N.proposals(n, B, 10, w, l, [true, false])) === json(O.proposals(n, B, 10, w, l, [true, false])), `proposals(${n},${B},${w},${l})`);
}
for (let S = 1; S <= 128; S *= 2) for (let r = 0; r < 8; r++) ok(N.roundName(S, r) === O.roundName(S, r), `roundName(${S},${r})`);
for (let i = 0; i < 60; i++) ok(N.poolName(i) === O.poolName(i), `poolName(${i})`);
for (const m of [0, 5, 59, 60, 61, 125, 600]) ok(N.fmtMin(m) === O.fmtMin(m), `fmtMin(${m})`);
for (let M = 0; M < 70; M++) { ok(json(N.bracketInfo(M)) === json(O.bracketInfo(M)), `bracketInfo(${M})`); ok(json(N.koRounds(M)) === json(O.koRounds(M)), `koRounds(${M})`); }

// ---------- 2. complete toernooien naast elkaar ----------
const NS = [8, 13, 24, 37], BS = [2, 4, 6];
const SETTINGS = [
  { wCount: 2, lCount: 2, thirdW: false, thirdL: false },
  { wCount: 2, lCount: -1, thirdW: true, thirdL: true },
  { wCount: 1, lCount: 1, thirdW: true, thirdL: false },
  { wCount: 3, lCount: -1, thirdW: false, thirdL: true },
];
let scenario = 0, stappen = 0, uitslagen = 0;
for (const n of NS) for (const B of BS) for (const set of SETTINGS) {
  scenario++;
  const seed = n * 1000 + B * 10 + scenario;
  const players = Array.from({ length: n }, (_, i) => ({ id: "p" + (i + 1), name: "Speler " + String(i + 1).padStart(2, "0") }));
  const basis = { v: 1, name: "Test", phase: "pools", created: 0, seq: n + 1, players, settings: Object.assign({}, N.STANDAARD_INSTELLINGEN, { boards: B }, set), plan: null, pools: [], ko: null };
  const props = N.proposals(n, B, 10, set.wCount, set.lCount, [set.thirdW, set.thirdL]);
  const sizes = props[0].sizes;
  // poules loten (offline: drawPools in de UI = shuffle + assignBoards)
  const a = kopie(basis), b = kopie(basis);
  N.poulesLoten(a, sizes, rng(seed));
  const ids = O.shuffle(b.players.map((p) => p.id), rng(seed)), boards = O.assignBoards(sizes, B);
  let k = 0; b.pools = sizes.map((s, i) => ({ name: O.poolName(i), board: boards[i], players: ids.slice(k, k += s), ranking: [] }));
  ok(json(a) === json(b), `scenario ${scenario}: poules loten`);
  a.phase = b.phase = "poolplay";
  // eindstanden: in willekeurige volgorde aantikken (laatste plek gaat automatisch)
  const r1 = rng(seed + 1);
  for (let pi = 0; pi < a.pools.length; pi++) {
    const volgorde = N.shuffle(a.pools[pi].players, r1);
    for (const pid of volgorde) { if (N.pouleAf(a.pools[pi])) break; N.plaatsTikken(a, pi, pid); }
    b.pools[pi].ranking = a.pools[pi].ranking.slice();
  }
  ok(a.pools.every(N.pouleAf), `scenario ${scenario}: alle poules afgerond`);
  ok(json(N.qualifiers(a.pools, set.wCount, set.lCount)) === json(O.qualifiers(b.pools, set.wCount, set.lCount)), `scenario ${scenario}: doorgaande spelers`);
  ok(N.koGenerate(a, rng(seed + 2)) === true && O.koGenerate(b, rng(seed + 2)) === true, `scenario ${scenario}: schema maken`);
  ok(json(a) === json(b), `scenario ${scenario}: knock-outschema gelijk`);
  for (const key of ["W", "L"]) if (a.ko.brackets[key]) ok(json(N.bracketReport(a.ko.brackets[key])) === json(O.bracketReport(b.ko.brackets[key])), `scenario ${scenario}: rapport ${key}`);

  // wedstrijden spelen met af en toe een correctie, handmatige teller, bord verplaatsen of bord buiten gebruik
  const r2 = rng(seed + 3);
  for (let guard = 0; guard < 600; guard++) {
    const resA = N.koResolve(a), resB = O.koResolve(b);
    ok(json(resA.list.map((d) => [d.id, d.status, d.winner, d.players])) === json(resB.list.map((d) => [d.id, d.status, d.winner, d.players])), `scenario ${scenario}: afgeleide toestand stap ${guard}`);
    const opBord = resA.list.filter((d) => d.status === "bord");
    const x = r2();
    if (!opBord.length) {
      const uit = a.ko.boards.find((bd) => bd.off);
      if (uit) { uit.off = false; b.ko.boards.find((bd) => bd.n === uit.n).off = false; N.koRefresh(a); O.koRefresh(b); stappen++; continue; }
      break;
    }
    const d = opBord[Math.floor(r2() * opBord.length)];
    let ra, rb;
    if (x < 0.06) {
      const gespeeld = resA.list.filter((w) => w.status === "gespeeld" && N.koCanEdit(resA, w));
      if (gespeeld.length) { const g = gespeeld[Math.floor(r2() * gespeeld.length)]; ra = N.koClear(a, g.id); rb = O.koClear(b, g.id); }
    } else if (x < 0.1) {
      const kand = a.players.filter((p) => !d.players.includes(p.id));
      const p = kand[Math.floor(r2() * kand.length)].id; ra = N.koSetTeller(a, d.id, p); rb = O.koSetTeller(b, d.id, p);
    } else if (x < 0.13) {
      const vrij = a.ko.boards.filter((bd) => !bd.off && !bd.matchId);
      if (vrij.length) { ra = N.koMoveBoard(a, d.id, vrij[0].n); rb = O.koMoveBoard(b, d.id, vrij[0].n); }
    } else if (x < 0.15 && a.ko.boards.filter((bd) => !bd.off).length > 1) {
      const bd = a.ko.boards.find((y) => y.matchId === d.id); bd.off = true; b.ko.boards.find((y) => y.n === bd.n).off = true; N.koRefresh(a); O.koRefresh(b); ra = rb = true;
    } else {
      const w = d.players[r2() < 0.5 ? 0 : 1]; ra = N.koSetWinner(a, d.id, w); rb = O.koSetWinner(b, d.id, w); uitslagen++;
    }
    ok(ra === rb, `scenario ${scenario}: uitkomst actie ${guard} (${ra} / ${rb})`);
    ok(json(a) === json(b), `scenario ${scenario}: stand na stap ${guard}`);
    stappen++;
  }
  ok(N.koKlaar(a), `scenario ${scenario}: knock-out afgerond`);
  for (const key of ["W", "L"]) ok(json(N.koBracketState(a, N.koResolve(a), key)) === json(O.koBracketState(b, O.koResolve(b), key)), `scenario ${scenario}: eindstand ${key}`);

  // eindresultaten voor de historie
  const er = N.eindresultaten(a);
  ok(er.length === n, `scenario ${scenario}: resultaat voor elke speler`);
  ok(er.every((r) => r.poule && r.poule_plek >= 1), `scenario ${scenario}: poule en plek ingevuld`);
  for (const key of ["W", "L"]) {
    const br = a.ko.brackets[key]; if (!br) continue;
    const ronde = key === "W" ? "WR" : "VR", rij = er.filter((r) => r.ronde === ronde);
    ok(rij.length === br.ent.length, `scenario ${scenario}: ${ronde} aantal`);
    ok(rij.filter((r) => r.eindplaats === 1).length === 1, `scenario ${scenario}: ${ronde} precies één winnaar`);
    if (br.size >= 2) ok(rij.filter((r) => r.eindplaats === 2).length === 1, `scenario ${scenario}: ${ronde} precies één finalist`);
    if (N.koResolve(a).map[key + ":T"]) ok(rij.filter((r) => r.eindplaats === 3).length === 1 && rij.filter((r) => r.eindplaats === 4).length === 1, `scenario ${scenario}: ${ronde} 3e en 4e`);
    ok(rij.every((r) => r.bereikt), `scenario ${scenario}: ${ronde} bereikt ingevuld`);
  }

  // afdrukken: alle documenten zijn op te bouwen en bevatten de namen
  const pr = maakAfdrukken(a);
  for (const doc of Object.keys(pr.DOCS)) {
    const arg = doc.startsWith("blank") && doc !== "blank" && doc !== "blankOverview" && doc !== "blankRegister" ? (doc === "blankBracket" ? "16" : "5") : (doc.startsWith("pool") ? "all" : null);
    if ((doc === "bracketW" || doc === "bracketL") && !(a.ko.brackets[doc.slice(-1)]?.size >= 2)) continue;
    const h = pr.buildDoc(doc, arg);
    ok(typeof h === "string" && h.includes("pr-page"), `scenario ${scenario}: document ${doc}`);
  }
  ok(pr.buildDoc("poolOverview", null).includes("Speler 01"), `scenario ${scenario}: poule-indeling met namen`);
}

console.log(`${scenario} toernooien, ${stappen} stappen, ${uitslagen} uitslagen vergeleken met de offline app`);
console.log(`${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
