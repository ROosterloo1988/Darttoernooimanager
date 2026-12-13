// Overzichtstest voor de gevraagde combinaties: 8/13/24/37 deelnemers × 2/4/6 borden.
// Speelt per combinatie het aanbevolen voorstel volledig uit en controleert byes en de teller-regel.
// Gebruik: node tests/matrix.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'darttoernooi.html'), 'utf8');
const code = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(code, ctx);
const L = ctx.DartLogic;

function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('  FOUT: ' + msg); } }

const rows = [];
for (const lCount of [2, -1]) for (const N of [8, 13, 24, 37]) for (const B of [2, 4, 6]) {
  const r = rng(N * 100 + B * 7 + (lCount < 0 ? 1 : 0));
  const props = L.proposals(N, B, 10, 2, lCount, [false, false]);
  ok(props.length >= 3, `N=${N} B=${B}: ${props.length} voorstellen`);
  const p = props[0];
  const players = Array.from({ length: N }, (_, i) => ({ id: 'p' + (i + 1), name: 'Speler ' + (i + 1) }));
  const ids = L.shuffle(players.map(x => x.id), r), boards = L.assignBoards(p.sizes, B);
  let k = 0;
  const pools = p.sizes.map((n, i) => ({ name: L.poolName(i), board: boards[i], players: ids.slice(k, k += n), ranking: [] }));
  pools.forEach(pl => { pl.ranking = L.shuffle(pl.players, r); });
  const st = { v: 1, phase: 'poolplay', players, settings: { boards: B, minutes: 10, wCount: 2, lCount, thirdW: false, thirdL: false }, pools, ko: null };
  ok(L.koGenerate(st, r) === true, `N=${N} B=${B}: schema maken mislukt`);

  const row = { N, B, opzet: L.describeSizes(p.sizes), W: '', L: '', regel: 0, eerste: 0, anders: 0, leeg: 0 };
  for (const key of ['W', 'L']) {
    const br = st.ko.brackets[key]; if (!br || br.ent.length < 2) { row[key] = br ? br.ent.length + ' sp.' : '—'; continue; }
    const M = br.ent.length, S = br.size, rep = L.bracketReport(br);
    ok(rep.byes.length === S - M, `N=${N} B=${B} ${key}: ${rep.byes.length} byes i.p.v. ${S - M}`);
    ok(rep.ok, `N=${N} B=${B} ${key}: zelfde poule in ronde 1`);
    // byes eerst naar poulewinnaars (plaats 1 in de poule / beste plaats in deze ronde)
    const place = {}; br.ent.forEach(e => { place[e.pid] = e.place; });
    const best = Math.min(...br.ent.map(e => e.place));
    const nBest = br.ent.filter(e => e.place === best).length;
    const byesToBest = rep.byes.filter(pid => place[pid] === best).length;
    ok(byesToBest === Math.min(rep.byes.length, nBest), `N=${N} B=${B} ${key}: byes niet eerst naar beste plaats`);
    // eerste ronde: nooit twee spelers uit dezelfde poule
    const pool = {}; br.ent.forEach(e => { pool[e.pid] = e.pool; });
    for (let i = 0; i < S; i += 2) { const a = br.slots[i], b = br.slots[i + 1]; if (a != null && b != null) ok(pool[a] !== pool[b], `N=${N} B=${B} ${key}: ronde 1 zelfde poule`); }
    row[key] = `${M} sp. → ${S}-schema, ${rep.byes.length} bye${rep.byes.length === 1 ? '' : 's'}`;
  }

  // volledig uitspelen en de teller-regel bij elke bordtoewijzing controleren
  const seen = new Set();
  for (let guard = 0; guard < 500; guard++) {
    const res = L.koResolve(st);
    for (const b of st.ko.boards) {
      if (!b.matchId || seen.has(b.matchId)) continue;
      seen.add(b.matchId);
      const d = res.map[b.matchId], m = st.ko.m[b.matchId];
      const busy = L.busySet(st, res, d.id);
      const anyFree = st.players.some(x => !d.players.includes(x.id) && !busy.has(x.id));
      if (!m.teller) { ok(!anyFree, `N=${N} B=${B}: bord ${b.n} zonder teller terwijl er iemand vrij is`); row.leeg++; continue; }
      ok(!d.players.includes(m.teller) && !busy.has(m.teller), `N=${N} B=${B}: ongeldige teller op bord ${b.n}`);
      const prev = b.log[b.log.length - 1], los = prev && res.map[prev] ? res.map[prev].loser : null;
      if (los && !d.players.includes(los) && !busy.has(los)) { ok(m.teller === los, `N=${N} B=${B}: bord ${b.n} teller is niet de vorige verliezer`); row.regel++; }
      else {
        if (!prev) row.eerste++; else row.anders++;
        // voorstel moet een uitgeschakelde speler zijn als er een vrij is
        const pending = L.pendingSet(st, res);
        const freeOut = st.players.some(x => !pending.has(x.id) && !busy.has(x.id) && !d.players.includes(x.id));
        if (freeOut) ok(!pending.has(m.teller), `N=${N} B=${B}: voorgestelde teller is nog niet uitgeschakeld`);
      }
    }
    const live = st.ko.boards.filter(b => b.matchId);
    if (!live.length) break;
    const d = res.map[live[Math.floor(r() * live.length)].matchId];
    ok(L.koSetWinner(st, d.id, d.players[r() < 0.5 ? 0 : 1]) === true, `N=${N} B=${B}: winnaar zetten mislukt`);
  }
  const res = L.koResolve(st);
  ok(res.list.every(d => d.winner), `N=${N} B=${B}: niet alles gespeeld`);
  rows.push(Object.assign({ verliezers: lCount < 0 ? 'alle overigen' : '3e+4e' }, row));
}

console.table(rows.map(x => ({ 'verl.ronde': x.verliezers, N: x.N, borden: x.B, poules: x.opzet, winnaarsronde: x.W, verliezersronde: x.L, 'teller=vorige verliezer': x.regel, 'eerste op bord': x.eerste, 'verliezer niet beschikbaar': x.anders, 'niemand vrij': x.leeg })));
console.log(fails ? `${fails} fouten` : 'Alle combinaties kloppen.');
process.exit(fails ? 1 : 0);
