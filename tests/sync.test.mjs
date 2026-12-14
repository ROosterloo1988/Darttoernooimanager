// Fase 6 (zonder database): verschillen, drieweg-samenvoegen van offline stappen, back-ups en id's vervangen.
// Gebruik: node tests/sync.test.mjs
import * as D from '../packages/dartlogica/src/index.ts';
import * as Y from '../packages/dartlogica/src/sync.ts';

let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const kopie = (x) => JSON.parse(JSON.stringify(x));
const spelers = (n) => D.range(n).map((i) => ({ id: 'p' + (i + 1), name: 'Speler ' + (i + 1) }));

/** Knock-out klaarzetten: n spelers, poules gespeeld, schema's gemaakt, borden toegewezen. */
function koStand(n, borden, seed) {
  const r = rnd(seed);
  const st = D.nieuweStand('Sync', 0);
  st.players = spelers(n);
  Object.assign(st.settings, { boards: borden, wCount: 2, lCount: 2 });
  st.phase = 'pools';
  D.poulesLoten(st, D.proposals(n, borden, 10, 2, 2)[0].sizes, r);
  st.phase = 'poolplay';
  for (const p of st.pools) p.ranking = D.shuffle(p.players, r);
  D.koGenerate(st, r);
  st.phase = 'knockout';
  D.koRefresh(st);
  return st;
}
/** Uitslag invoeren voor de wedstrijd op een bord (zoals de wedstrijdtafel doet). */
function uitslag(st, r, overslaan = new Set()) {
  const res = D.koResolve(st);
  const kand = st.ko.boards.filter((b) => b.matchId && !overslaan.has(b.matchId)).map((b) => res.map[b.matchId]).filter((d) => d && d.ready && !d.winner);
  if (!kand.length) return null;
  const d = kand[Math.floor(r() * kand.length)];
  const w = d.players[Math.floor(r() * 2)];
  if (D.koSetWinner(st, d.id, w, 1) !== true) return null;
  D.koRefresh(st);
  return d.id;
}
function consistent(st) {
  const res = D.koResolve(st);
  for (const b of st.ko.boards) {
    if (!b.matchId) continue;
    const d = res.map[b.matchId], m = st.ko.m[b.matchId];
    if (!d || d.winner || !d.ready || b.off || !m || m.board !== b.n) return false;
  }
  for (const id in st.ko.m) { const m = st.ko.m[id]; if (m.board && st.ko.boards.find((b) => b.n === m.board)?.matchId !== id) return false; }
  return true;
}

console.log('Verschillen');
{
  const r = rnd(1);
  let a = koStand(24, 6, 3), fout = 0, maxOps = 0;
  for (let i = 0; i < 60; i++) {
    const b = kopie(a);
    if (!uitslag(b, r)) break;
    const v = Y.verschil(a, b);
    maxOps = Math.max(maxOps, v.length);
    if (!Y.gelijk(Y.toepassen(a, v), b) || JSON.stringify(v).length > JSON.stringify(b).length) fout++;
    a = b;
  }
  ok(fout === 0, `verschil → toepassen geeft dezelfde stand terug (60 stappen, max ${maxOps} wijzigingen per stap, kleiner dan de stand)`);
  ok(Y.gelijk({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }) && !Y.gelijk({ a: 1 }, { a: 1, b: 2 }) && !Y.gelijk([1, 2], [2, 1]), 'gelijk: volgorde van sleutels doet niet ter zake, van lijsten wel');
  ok(Y.gelijk(Y.toepassen({ a: 1, b: 2 }, Y.verschil({ a: 1, b: 2 }, { a: 1, c: [3] })), { a: 1, c: [3] }), 'verwijderde en nieuwe sleutels');
}

console.log('Drieweg-samenvoegen (twee apparaten, verschillende wedstrijden)');
{
  let gelukt = 0, conflicten = 0, beide = 0, inconsistent = 0, totaal = 0;
  for (const [n, borden, seed] of [[12, 4, 1], [16, 6, 2], [24, 6, 3], [37, 8, 4], [64, 12, 5]]) {
    for (let ronde = 0; ronde < 20; ronde++) {
      const r = rnd(seed * 100 + ronde);
      const basis = koStand(n, borden, seed * 7 + ronde);
      // apparaat B (online) voert 1-3 uitslagen in; apparaat A (offline) 1-3 andere
      const B = kopie(basis), gedaanB = new Set();
      for (let i = 0, k = 1 + Math.floor(r() * 3); i < k; i++) { const id = uitslag(B, r); if (id) gedaanB.add(id); }
      const stappenA = []; let A = kopie(basis);
      for (let i = 0, k = 1 + Math.floor(r() * 3); i < k; i++) {
        const voor = kopie(A); const id = uitslag(A, r, gedaanB);
        if (id) stappenA.push({ voor, na: kopie(A), id });
      }
      let server = B;
      for (const s of stappenA) {
        totaal++;
        const u = Y.samenvoegen(server, s.voor, s.na);
        if (u.conflict) { conflicten++; if (process.env.TOON) console.log("    conflict", u.conflict); continue; }
        gelukt++; server = u.stand;
        if (!consistent(server)) inconsistent++;
      }
      const res = D.koResolve(server);
      if ([...gedaanB].every((id) => res.map[id].winner) && stappenA.every((s) => res.map[s.id]?.winner)) beide++;
    }
  }
  ok(conflicten === 0, `${totaal} offline stappen op een gewijzigde server: geen conflicten (${gelukt} samengevoegd)`);
  ok(beide === 100, `in alle 100 scenario's staan de uitslagen van beide apparaten erin (${beide})`);
  ok(inconsistent === 0, 'borden en wedstrijden blijven consistent na koRefresh');
}

console.log('Conflicten');
{
  const r = rnd(9);
  const basis = koStand(16, 4, 9);
  const res = D.koResolve(basis);
  const id = basis.ko.boards.find((b) => b.matchId).matchId, d = res.map[id];
  const A = kopie(basis); D.koSetWinner(A, id, d.players[0], 1); D.koRefresh(A);
  const B = kopie(basis); D.koSetWinner(B, id, d.players[1], 2); D.koRefresh(B);
  const u = Y.samenvoegen(B, basis, A);
  ok(!!u.conflict && u.conflict.includes(id) && u.conflict.endsWith('winner'), 'zelfde wedstrijd, andere winnaar → conflict (' + u.conflict + ')');
  const C = kopie(basis); D.koSetWinner(C, id, d.players[0], 1); D.koRefresh(C);
  const u2 = Y.samenvoegen(C, basis, A);
  ok(!u2.conflict && D.koResolve(u2.stand).map[id].winner === d.players[0], 'zelfde wedstrijd, zelfde winnaar → geen conflict');
  ok(Y.gelijk(Y.samenvoegen(basis, basis, A).stand, A), 'server ongewijzigd → precies de offline stand');
  // poules: twee apparaten tikken een andere poule af
  const p = D.nieuweStand('P', 0); p.players = spelers(12); p.phase = 'pools'; D.poulesLoten(p, [4, 4, 4], r); p.phase = 'poolplay';
  const pa = kopie(p); pa.pools[0].ranking = [...pa.pools[0].players];
  const pb = kopie(p); pb.pools[1].ranking = [...pb.pools[1].players].reverse();
  const u3 = Y.samenvoegen(pb, p, pa);
  ok(!u3.conflict && u3.stand.pools[0].ranking.length === 4 && u3.stand.pools[1].ranking[0] === pb.pools[1].players[3], 'poules: eindstanden van twee apparaten samengevoegd');
  const pc = kopie(p); pc.pools[0].ranking = [...pc.pools[0].players].reverse();
  ok(!!Y.samenvoegen(pc, p, pa).conflict, 'poules: dezelfde poule anders afgetikt → conflict');
  ok(!!Y.samenvoegen(null, p, pa).conflict && !!Y.samenvoegen(pa, p, null).conflict, 'lege stand (heropend) → conflict');
}

console.log('Back-ups en id\'s');
{
  const st = koStand(16, 4, 11);
  for (let i = 0; i < 6; i++) uitslag(st, rnd(i));
  const bestand = JSON.stringify({ app: 'darttoernooi', v: 1, exported: new Date().toISOString(), state: st }, null, 1);
  const b = Y.backupLezen(bestand);
  ok(!!b && Y.gelijk(b, st), 'back-up van de offline app wordt gelezen');
  ok(Y.gelijk(Y.backupLezen(JSON.stringify(st)), st), 'losse stand wordt ook gelezen');
  ok(Y.backupLezen('{"app":"iets"}') === null && Y.backupLezen('geen json') === null && Y.backupLezen(JSON.stringify({ state: { v: 2 } })) === null, 'ongeldige bestanden worden geweigerd');
  ok(Y.backupLezen(JSON.stringify({ ...st, players: [{ id: 'p1', name: ' ' }] })) === null, 'speler zonder naam → geweigerd');
  const map = Object.fromEntries(st.players.map((p, i) => [p.id, '00000000-0000-4000-a000-' + String(i).padStart(12, '0')]));
  const v = Y.spelersVervangen(st, map);
  const tekst = JSON.stringify(v);
  ok(!/"p\d+"/.test(tekst), 'na vervangen komt geen enkel offline id meer voor');
  const rv = D.koResolve(v), ro = D.koResolve(st);
  ok(ro.list.every((d) => (d.winner ? map[d.winner] : null) === (rv.map[d.id].winner ?? null)), 'alle winnaars kloppen na vervangen');
  ok(D.eindresultaten(st).length === D.eindresultaten(v).length && D.eindresultaten(v).every((e) => Object.values(map).includes(e.pid)), 'eindresultaten verwijzen naar de nieuwe id\'s');
  ok(Y.gelijk(Y.spelersVervangen(v, Object.fromEntries(Object.entries(map).map(([a, b]) => [b, a]))), st), 'terug vervangen geeft de oorspronkelijke stand');
  const dub = kopie(st); dub.players[1].name = '  speler   1 ';
  ok(Y.dubbeleNamen(dub).join() === 'Speler 1' && Y.dubbeleNamen(st).length === 0, 'dubbele namen worden gevonden');
}

console.log(`\n${checks - fouten}/${checks} geslaagd`);
process.exit(fouten ? 1 : 0);
