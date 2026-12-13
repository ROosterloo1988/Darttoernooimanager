// Test van de toernooilogica uit darttoernooi.html (zonder browser).
// Gebruik: node tests/logic.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'darttoernooi.html'), 'utf8');
const code = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(code, ctx);
const L = ctx.DartLogic;

function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let failures = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { failures++; if (failures < 4000) console.log('  FOUT: ' + msg); } }

// ---------- 1. Poule-speelvolgorde en tellers ----------
for (let n = 2; n <= 10; n++) {
  const ids = Array.from({ length: n }, (_, i) => 'x' + i);
  const s = L.poolSchedule(ids);
  ok(s.length === n * (n - 1) / 2, `poule ${n}: aantal wedstrijden`);
  const seen = new Set(); const cnt = {};
  for (const m of s) {
    const k = [m.a, m.b].sort().join('-'); ok(!seen.has(k), `poule ${n}: dubbele wedstrijd`); seen.add(k);
    if (n >= 3) { ok(m.t && m.t !== m.a && m.t !== m.b && ids.includes(m.t), `poule ${n}: teller ongeldig`); cnt[m.t] = (cnt[m.t] || 0) + 1; }
  }
  if (n >= 3) { const v = ids.map(i => cnt[i] || 0); ok(Math.max(...v) - Math.min(...v) <= 1, `poule ${n}: tellers niet eerlijk verdeeld ${v}`); }
  // niemand twee keer achter elkaar spelen waar dat kan (n>=5)
  if (n >= 5) { let b2b = 0; for (let k = 1; k < s.length; k++) if ([s[k].a, s[k].b].some(p => p === s[k - 1].a || p === s[k - 1].b)) b2b++; ok(b2b === 0, `poule ${n}: ${b2b}x direct na elkaar spelen`); }
}

// ---------- 2. Scenario's ----------
const NS = [8, 13, 24, 37], BS = [2, 4, 6];
const SETTINGS = [
  { wCount: 2, lCount: 2, thirdW: false, thirdL: false },
  { wCount: 2, lCount: -1, thirdW: true, thirdL: true },
  { wCount: 1, lCount: 1, thirdW: true, thirdL: false },
  { wCount: 2, lCount: 0, thirdW: false, thirdL: false },
  { wCount: 3, lCount: -1, thirdW: false, thirdL: true },
];
const stats = { scen: 0, brackets: 0, matches: 0, ruleTellers: 0, fallbackTellers: 0, corrections: 0, clears: 0, byes: 0, latestMeet: {} };

function makeState(N, B, sizes, set, r) {
  const players = Array.from({ length: N }, (_, i) => ({ id: 'p' + (i + 1), name: 'Speler ' + (i + 1) }));
  const ids = L.shuffle(players.map(p => p.id), r);
  const boards = L.assignBoards(sizes, B);
  let k = 0;
  const pools = sizes.map((n, i) => ({ name: L.poolName(i), board: boards[i], players: ids.slice(k, k += n), ranking: [] }));
  pools.forEach(p => { p.ranking = L.shuffle(p.players, r); });
  return { v: 1, phase: 'poolplay', players, settings: Object.assign({ boards: B, minutes: 10 }, set), pools, ko: null };
}

function checkBracket(st, key, label) {
  const br = st.ko.brackets[key]; if (!br) return;
  stats.brackets++;
  const M = br.ent.length;
  if (M < 2) return;
  const S = br.size;
  ok(S === L.nextPow2(M), `${label}: schemagrootte`);
  const placed = br.slots.filter(x => x != null);
  ok(placed.length === M && new Set(placed).size === M, `${label}: elke speler precies één keer`);
  ok(br.ent.every(e => placed.includes(e.pid)), `${label}: speler ontbreekt`);
  // byes: geen ronde-1 duel bye-bye
  for (let k = 0; k < S; k += 2) ok(br.slots[k] != null || br.slots[k + 1] != null, `${label}: twee byes tegen elkaar`);
  const rep = L.bracketReport(br);
  stats.byes += rep.byes.length;
  ok(rep.byes.length === S - M, `${label}: aantal byes ${rep.byes.length} != ${S - M}`);
  // byes naar best geplaatsten
  const placeOf = {}; br.ent.forEach(e => placeOf[e.pid] = e.place);
  const byeSet = new Set(rep.byes);
  const worstBye = Math.max(-Infinity, ...rep.byes.map(p => placeOf[p]));
  const bestNoBye = Math.min(Infinity, ...br.ent.filter(e => !byeSet.has(e.pid)).map(e => e.place));
  ok(!rep.byes.length || worstBye <= bestNoBye, `${label}: bye voor plaats ${worstBye} terwijl plaats ${bestNoBye} geen bye heeft`);
  // harde regel: zelfde poule
  ok(rep.ok, `${label}: zelfde-poule-regel geschonden: ${JSON.stringify(rep.problems)}`);
  const R = L.log2(S);
  // expliciet: 2 per poule => pas in de finale (tegengestelde helften)
  const byPool = {}; br.ent.forEach(e => (byPool[e.pool] = byPool[e.pool] || []).push(e.pid));
  const pos = {}; br.slots.forEach((p, i) => { if (p != null) pos[p] = i; });
  for (const pool in byPool) {
    const g = byPool[pool];
    if (g.length === 2) ok(L.meetRound(pos[g[0]], pos[g[1]]) === R, `${label}: poule ${pool} 2 spelers niet in tegenovergestelde helften`);
    if (g.length >= 3 && g.length <= 4 && R >= 2) { const q = new Set(g.map(p => pos[p] >> (R - 2))); ok(q.size === g.length, `${label}: poule ${pool} ${g.length} spelers niet in verschillende kwarten`); }
  }
  const nm = rep.earliest ? L.roundName(S, rep.earliest - 1) : 'n.v.t.'; stats.latestMeet[nm] = (stats.latestMeet[nm] || 0) + 1;
  // poulewinnaars niet tegen elkaar in ronde 1 (als vermijdbaar)
  if (rep.r1TopAvoidable) ok(rep.r1Top === 0, `${label}: ${rep.r1Top}x twee toppers tegen elkaar in ronde 1`);
}

function checkInvariants(st, label) {
  const res = L.koResolve(st);
  const assigned = st.ko.boards.filter(b => b.matchId);
  const seen = new Map(); // pid -> rol
  for (const b of assigned) {
    const d = res.map[b.matchId];
    ok(d && d.status === 'bord' && d.ready && !d.winner, `${label}: bord ${b.n} heeft ongeldige wedstrijd`);
    const m = st.ko.m[b.matchId];
    ok(m.board === b.n, `${label}: meta.board klopt niet`);
    for (const p of d.players) { ok(!seen.has(p), `${label}: speler ${p} dubbel bezet`); seen.set(p, 'speler'); }
  }
  for (const b of assigned) {
    const d = res.map[b.matchId], m = st.ko.m[b.matchId];
    if (m.teller) { ok(!d.players.includes(m.teller), `${label}: teller speelt zelf`); ok(!seen.has(m.teller), `${label}: teller ${m.teller} dubbel bezet (${seen.get(m.teller)})`); seen.set(m.teller, 'teller'); }
    // TELLER-REGEL
    const prev = b.log[b.log.length - 1];
    if (prev) {
      const los = res.map[prev].loser;
      const busy = L.busySet(st, res, d.id);
      if (m.tellerRule) ok(m.teller === los, `${label}: bord ${b.n} teller gemarkeerd als regel maar is niet de vorige verliezer`);
      if (los && !d.players.includes(los) && !busy.has(los) && m.tellerAuto !== false) ok(m.teller === los, `${label}: bord ${b.n} teller ${m.teller} maar vorige verliezer ${los} was beschikbaar`);
    }
  }
  // geen stilstand: vrij bord + speelbare wedstrijd zonder bezette spelers
  const free = st.ko.boards.filter(b => !b.matchId && !b.off);
  if (free.length) {
    const busy = L.busySet(st, res, null);
    const playable = res.list.filter(d => d.status === 'gereed' && !d.players.some(p => busy.has(p)));
    ok(playable.length === 0, `${label}: ${playable.length} speelbare wedstrijden terwijl bord vrij`);
  }
  return res;
}

let scenarioNo = 0;
for (const N of NS) for (const B of BS) {
  const props = L.proposals(N, B, 10, 2, 2, [false, false]);
  ok(props.length >= 3, `N=${N} B=${B}: minder dan 3 voorstellen (${props.length})`);
  for (const p of props) {
    ok(p.sizes.reduce((a, b) => a + b, 0) === N, `voorstel ${p.key} telt niet op tot ${N}`);
    for (const set of SETTINGS) {
      scenarioNo++;
      const r = rng(1000 + scenarioNo * 7);
      const st = makeState(N, B, p.sizes, set, r);
      const label = `N=${N} B=${B} ${L.describeSizes(p.sizes)} w=${set.wCount} l=${set.lCount}`;
      const g = L.koGenerate(st, r);
      ok(g === true, `${label}: genereren mislukt ${g}`);
      stats.scen++;
      // kwalificaties tellen
      const q = L.qualifiers(st.pools, set.wCount, set.lCount);
      const expectW = p.sizes.reduce((a, s) => a + L.qualCount(s, set.wCount, set.lCount).w, 0);
      const expectL = p.sizes.reduce((a, s) => a + L.qualCount(s, set.wCount, set.lCount).l, 0);
      ok(q.W.length === expectW && q.L.length === expectL, `${label}: aantal doorgaande spelers`);
      checkBracket(st, 'W', label + ' [W]'); checkBracket(st, 'L', label + ' [L]');
      // simulatie
      let guard = 0;
      while (guard++ < 1000) {
        const res = checkInvariants(st, label);
        const assigned = st.ko.boards.filter(b => b.matchId);
        // rapporteer regel/fallback tellers
        if (!assigned.length) {
          const open = res.list.filter(d => !d.winner && !d.bye);
          ok(open.length === 0, `${label}: vastgelopen met ${open.length} open wedstrijden`);
          break;
        }
        // af en toe een correctie
        const roll = r();
        const played = res.list.filter(d => d.winner && !d.bye && L.koCanEdit(res, d));
        if (roll < 0.12 && played.length) {
          const d = played[Math.floor(r() * played.length)];
          const other = d.players.find(x => x !== d.winner);
          ok(L.koSetWinner(st, d.id, other) === true, `${label}: correctie mislukt`);
          stats.corrections++;
          const res2 = L.koResolve(st);
          ok(res2.map[d.id].winner === other, `${label}: correctie niet doorgevoerd`);
          for (const dep of L.koDependents(res2, res2.map[d.id])) ok(dep.players.includes(other) || dep.third, `${label}: correctie niet doorgeschoven`);
          continue;
        }
        if (roll < 0.17 && played.length) {
          const d = played[Math.floor(r() * played.length)];
          ok(L.koClear(st, d.id) === true, `${label}: wissen mislukt`); stats.clears++;
          continue;
        }
        // geblokkeerde correctie moet geweigerd worden
        const locked = res.list.find(d => d.winner && !d.bye && !L.koCanEdit(res, d));
        if (locked) ok(typeof L.koSetWinner(st, locked.id, locked.loser) === 'string', `${label}: correctie had geweigerd moeten worden`);
        const b = assigned[Math.floor(r() * assigned.length)];
        const d = res.map[b.matchId], m = st.ko.m[b.matchId];
        if (m.tellerRule) stats.ruleTellers++; else stats.fallbackTellers++;
        const w = d.players[r() < 0.5 ? 0 : 1];
        ok(L.koSetWinner(st, d.id, w) === true, `${label}: winnaar zetten mislukt`);
        stats.matches++;
      }
      // eindcontrole
      const res = L.koResolve(st);
      for (const key of ['W', 'L']) {
        const br = st.ko.brackets[key]; if (!br || br.size < 2) continue;
        const bs = L.koBracketState(st, res, key);
        ok(bs.done && bs.champion, `${label} [${key}]: geen kampioen`);
        const realMatches = res.list.filter(x => x.br === key && !x.bye);
        ok(realMatches.length === br.ent.length - 1 + (res.map[key + ':T'] ? 1 : 0), `${label} [${key}]: aantal wedstrijden ${realMatches.length}`);
        ok(realMatches.every(x => x.winner), `${label} [${key}]: niet alles gespeeld`);
      }
    }
  }
}

// ---------- 3. Voorbeeld uit de opdracht: 4 poules, 1e en 2e ----------
{
  const ents = [];
  ['A', 'B', 'C', 'D'].forEach((_, pi) => { ents.push({ pid: '1' + 'ABCD'[pi], pool: pi, place: 1 }); ents.push({ pid: '2' + 'ABCD'[pi], pool: pi, place: 2 }); });
  for (let t = 0; t < 20; t++) {
    const b = L.buildBracket(ents, rng(t));
    const pairs = []; for (let k = 0; k < 8; k += 2) pairs.push(b.slots[k] + '-' + b.slots[k + 1]);
    ok(pairs.every(p => p[0] !== p[3] && p[1] !== p[4]), 'voorbeeld: 1e tegen 2e in ronde 1: ' + pairs);
    const half = s => b.slots.indexOf(s) >> 2;
    ok(['A', 'B', 'C', 'D'].every(x => half('1' + x) !== half('2' + x)), 'voorbeeld: zelfde poule in zelfde helft');
    if (t === 0) console.log('Voorbeeld 4 poules → eerste ronde:', pairs.join(' | '), '(boven: ' + pairs.slice(0, 2).join(', ') + ' / onder: ' + pairs.slice(2).join(', ') + ')');
  }
}

console.log('\nScenario\'s gesimuleerd:', stats.scen, '| schema\'s:', stats.brackets, '| wedstrijden gespeeld:', stats.matches, '| byes:', stats.byes);
console.log('Tellers volgens regel (verliezer vorige wedstrijd op bord):', stats.ruleTellers, '| voorgesteld (eerste wedstrijd op bord e.d.):', stats.fallbackTellers);
console.log('Correcties:', stats.corrections, '| gewiste uitslagen:', stats.clears);
console.log('Vroegste treffen zelfde poule:', JSON.stringify(stats.latestMeet));
console.log(`\n${checks} controles, ${failures} fouten`);
process.exit(failures ? 1 : 0);
