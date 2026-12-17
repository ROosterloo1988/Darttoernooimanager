/*
 * Toernooilogica van Darttoernooi: poule-indeling, speelvolgorde met tellers, knock-outschema's,
 * bordtoewijzing en de teller-regel.
 *
 * Dit is een getrouwe TypeScript-versie van `DartLogic` uit offline/darttoernooi.html. De stand
 * (`Stand`) heeft exact hetzelfde JSON-formaat als de offline app, zodat back-ups uitwisselbaar zijn.
 * tests/dartlogica.test.mjs controleert dat beide versies op dezelfde invoer dezelfde uitkomst geven.
 *
 * Alleen "erasable" TypeScript (geen enums e.d.), zodat Node dit bestand direct kan draaien.
 */
import { deelnemerSterkte } from "./poulestand.ts";

/* ---------- typen (JSON-formaat van de offline app, v1) ---------- */
export type Fase = "register" | "pools" | "poolplay" | "knockout";
/** Deelnemer: een speler, of (v2) een koppel met `leden` = de twee persoon-id's. Zie deelnemers.ts. */
export type Speler = { id: string; name: string; leden?: string[] };
/** Uitslag van een poulewedstrijd (v2, optioneel; alleen bij scoren op de tablet). a/b zoals in het schema.
 *  la/lb = gewonnen legs, sa/sb = gewonnen sets (als er sets zijn), pa/da en pb/db = punten en darts (gemiddelde). */
export type PouleUitslag = { a: string; b: string; w: string; la: number; lb: number; sa?: number; sb?: number; pa?: number; da?: number; pb?: number; db?: number };
export type Poule = {
  name: string; board: number; players: string[]; ranking: string[];
  uitslagen?: Record<string, PouleUitslag>;   // v2, optioneel: per wedstrijdnummer in het schema (1, 2, …)
  rankingBron?: "auto" | "handmatig";          // v2, optioneel: eindstand berekend uit de uitslagen of aangetikt
};
/** Volgorde bij gelijke punten (v2). Zie poulestand.ts. */
export type Tiebreaker = "saldo" | "onderling" | "gemiddelde" | "legs";
export type Instellingen = {
  boards: number; minutes: number; wCount: number; lCount: number; thirdW: boolean; thirdL: boolean;
  bestOfPool: number; bestOfKO: number; bestOfFinal: number; slipStats: boolean;
  tiebreakers?: Tiebreaker[];                  // v2, optioneel; standaard saldo, onderling, gemiddelde, legs
  bestOfRonden?: Record<string, number>;       // v2, optioneel: best of per knock-outronde, zie bestOfVoor
  doorPerGrootte?: Record<string, number>;     // v2, optioneel: naar de winnaarsronde per poulegrootte ({"5":3}), anders wCount
  aanvullen?: boolean;                         // v2, optioneel: winnaarsronde aanvullen tot 4/8/16/32 met de beste volgende nummers
  aanvulKeuze?: string[];                      // v2, optioneel: door de tafel gekozen aanvullers (als er geen uitslagen zijn)
};
/** Doorgangsregels die de planning beïnvloeden (v2). */
export type DoorgangExtra = Pick<Instellingen, "doorPerGrootte" | "aanvullen">;
export type Deelname = { pid: string; pool: number; place: number };
export type SchemaKey = "W" | "L";
export type Schema = { key: SchemaKey; title: string; size: number; slots: (string | null)[]; ent: Deelname[]; third: boolean };
export type Meta = {
  winner?: string | null; board?: number | null; slip?: boolean; playing?: boolean; t?: number;
  teller?: string | null; tellerAuto?: boolean; tellerRule?: boolean; tellerWhy?: string; playedOn?: number | null;
};
export type Bord = { n: number; matchId: string | null; log: string[]; off: boolean };
export type KnockOut = { brackets: { W: Schema | null; L: Schema | null }; m: Record<string, Meta>; boards: Bord[] };
export type Stand = {
  v: 1; name: string; phase: Fase; created: number; seq: number; players: Speler[];
  settings: Instellingen; plan: { sizes: number[] } | null; pools: Poule[]; ko: KnockOut | null;
};
export type Status = "bye" | "gespeeld" | "bord" | "gereed" | "wacht";
export type Wedstrijd = {
  id: string; br: SchemaKey; r: number; i: number; R: number; size: number; third: boolean;
  players: (string | null)[]; meta: Meta; bye?: boolean; ready: boolean;
  winner: string | null; loser: string | null; status: Status;
};
export type Afgeleid = { map: Record<string, Wedstrijd>; list: Wedstrijd[] };
export type Voorstel = ReturnType<typeof evalPlan>;
export type Rnd = () => number;
/** Resultaat van een actie: true = gelukt, string = foutmelding (stand wordt dan teruggezet), false = niets doen. */
export type ActieUitkomst = boolean | string | void;

/* ---------- basis ---------- */
export const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
export function shuffle<T>(arr: T[], rnd?: Rnd): T[] {
  rnd = rnd || Math.random; const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
export const nextPow2 = (n: number): number => { let s = 1; while (s < n) s *= 2; return s; };
export const log2 = (n: number): number => 31 - Math.clz32(n);
/** order[slot] = seed (1-based); standaard toernooiplaatsing */
export function seedOrder(S: number): number[] {
  let o = [1];
  while (o.length < S) { const n = o.length * 2, x: number[] = []; for (const s of o) x.push(s, n + 1 - s); o = x; }
  return o;
}
/** ronde (1 = eerste ronde, log2(S) = finale) waarin plekken a en b elkaar kunnen treffen */
export const meetRound = (a: number, b: number): number => 32 - Math.clz32(a ^ b);
export function roundName(S: number, r: number): string {
  const left = S >> r;
  const names: Record<number, string> = { 2: "Finale", 4: "Halve finale", 8: "Kwartfinale", 16: "Achtste finale", 32: "Zestiende finale", 64: "1/32 finale", 128: "1/64 finale" };
  return names[left] || ("Ronde " + (r + 1));
}
/** Sleutel van een knock-outronde voor settings.bestOfRonden: het aantal rondes vóór de finale
 *  ("1" = halve finale, "2" = kwartfinale, "3" = achtste finale, …), of "derde" voor de strijd om plek 3. */
export function rondeSleutel(d: { r: number; R: number; third: boolean }): string {
  return d.third ? "derde" : String(d.R - 1 - d.r);
}
/** Best of (legs) van een knock-outwedstrijd. De finale volgt bestOfFinal; een ronde zonder eigen keuze volgt bestOfKO. */
export function bestOfVoor(s: Instellingen, d: { r: number; R: number; third: boolean }): number {
  if (!d.third && d.r === d.R - 1) return s.bestOfFinal;
  const v = s.bestOfRonden?.[rondeSleutel(d)];
  return typeof v === "number" && v >= 1 && v % 2 === 1 ? v : s.bestOfKO;
}
/** De rondes van een schema met grootte S (zonder finale), voor de keuze per ronde: [sleutel, naam]. */
export function koRondes(S: number, metDerde: boolean): [string, string][] {
  const uit: [string, string][] = [];
  const R = Math.round(Math.log2(Math.max(2, S)));
  for (let r = 0; r < R - 1; r++) uit.push([String(R - 1 - r), roundName(S, r)]);
  if (metDerde) uit.push(["derde", "3e/4e plaats"]);
  return uit;
}
export const roundNameByNum = (S: number, roundNum: number): string => roundName(S, roundNum - 1);
export const poolName = (i: number): string => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26) + 1) : "");
export const rr = (n: number): number => n * (n - 1) / 2;
export const splitSizes = (N: number, P: number): number[] => { const b = Math.floor(N / P), x = N % P; return range(P).map(i => b + (i < x ? 1 : 0)); };
export function describeSizes(sizes: number[]): string {
  const m = new Map<number, number>(); sizes.forEach(s => m.set(s, (m.get(s) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[0] - a[0]).map(([s, c]) => c + " " + (c === 1 ? "poule" : "poules") + " van " + s).join(" en ");
}
export function fmtMin(m: number): string {
  m = Math.round(m); const h = Math.floor(m / 60), r = m % 60;
  if (!h) return r + " min";
  return h + "u" + (r ? " " + String(r).padStart(2, "0") + "m" : "");
}
/** Poules over borden verdelen (grootste eerst naar het minst belaste bord) */
export function assignBoards(sizes: number[], B: number): number[] {
  B = Math.max(1, B); const loads = new Array(B).fill(0), res = new Array(sizes.length);
  const idx = range(sizes.length).sort((a, b) => sizes[b] - sizes[a] || a - b);
  for (const i of idx) { let best = 0; for (let b = 1; b < B; b++) if (loads[b] < loads[best]) best = b; res[i] = best + 1; loads[best] += rr(sizes[i]); }
  return res;
}
/** Naar de winnaarsronde voor een poule van deze grootte (v2: per poulegrootte, anders w). */
export function wVoor(size: number, w: number, extra?: DoorgangExtra | null): number {
  const v = extra?.doorPerGrootte?.[String(size)];
  return typeof v === "number" && Number.isInteger(v) && v >= 1 ? v : w;
}
/** Aantallen voor winnaars- en verliezersronde bij deze poulegroottes, met per grootte en aanvullen (v2). */
export function doorgangAantallen(sizes: number[], w: number, l: number, extra?: DoorgangExtra | null): { W: number; L: number; aangevuld: number } {
  let W = 0, Lq = 0, over = 0;
  for (const s of sizes) { const q = qualCount(s, wVoor(s, w, extra), l); W += q.w; Lq += q.l; over += s - q.w; }
  let aangevuld = 0;
  if (extra?.aanvullen && W >= 2 && nextPow2(W) !== W) aangevuld = Math.min(nextPow2(W) - W, over);
  return { W: W + aangevuld, L: Math.max(0, Lq - aangevuld), aangevuld };
}
/** aantal doorgaande spelers per poule; l < 0 = alle overige */
export function qualCount(size: number, w: number, l: number): { w: number; l: number } {
  const wq = Math.min(size, w), rest = size - wq;
  return { w: wq, l: l < 0 ? rest : Math.min(rest, l) };
}
export function bracketInfo(M: number): { M: number; size: number; byes: number; fit: string } {
  if (M < 2) return { M, size: M, byes: 0, fit: M ? "enkel" : "geen" };
  const S = nextPow2(M);
  return { M, size: S, byes: S - M, fit: S === M ? "perfect" : (S - M <= S / 4 ? "goed" : "matig") };
}
/** echte wedstrijden per ronde */
export function koRounds(M: number): number[] {
  if (M < 2) return [];
  const S = nextPow2(M), R = log2(S), res: number[] = [];
  for (let r = 0; r < R; r++) res.push(r === 0 ? M - S / 2 : S >> (r + 1));
  return res;
}
export function koMinutes(Ms: number[], B: number, minutes: number, thirds?: boolean[]): number {
  const layers: Record<number, number> = {};
  Ms.forEach((M, k) => {
    const rrs = koRounds(M), R = rrs.length;
    rrs.forEach((c, r) => { const key = R - r; layers[key] = (layers[key] || 0) + c + ((thirds && thirds[k] && key === 1 && R >= 2) ? 1 : 0); });
  });
  let t = 0; for (const k in layers) t += Math.ceil(layers[k] / Math.max(1, B)) * minutes;
  return t;
}
export function evalPlan(sizes: number[], B: number, minutes: number, w: number, l: number, thirds?: boolean[], extra?: DoorgangExtra | null) {
  const P = sizes.length, matches = sizes.map(rr), total = matches.reduce((a, b) => a + b, 0);
  const boardOf = assignBoards(sizes, B), loads = new Array(B).fill(0), cnt = new Array(B).fill(0);
  boardOf.forEach((b, i) => { loads[b - 1] += matches[i]; cnt[b - 1]++; });
  const used = cnt.filter(c => c > 0);
  const poolMin = Math.max(...loads) * minutes;
  const { W, L: Lq } = doorgangAantallen(sizes, w, l, extra);
  const wInfo = bracketInfo(W), lInfo = bracketInfo(Lq);
  const koMin = koMinutes([W, Lq], B, minutes, thirds);
  const small = Math.min(...sizes) < 3;
  let score = poolMin + koMin + wInfo.byes * 4 + lInfo.byes * 2;
  sizes.forEach(s => { if (s < 4) score += 15 * (4 - s); if (s > 6) score += 10 * (s - 6); });
  if (small) score += 200;
  if (P < B) score += (B - P) * 3;
  return { key: sizes.join("-"), sizes, P, matches, total, boardOf, loads, ppbMin: Math.min(...used), ppbMax: Math.max(...used), boardsUsed: used.length, poolMin, koMin, W, L: Lq, wInfo, lInfo, small, score };
}
export function proposals(N: number, B: number, minutes: number, w: number, l: number, thirds?: boolean[], extra?: DoorgangExtra | null) {
  const all: ReturnType<typeof evalPlan>[] = [], maxSize = N <= 10 ? N : 8;
  for (let P = 1; P <= Math.floor(N / 2); P++) {
    const sizes = splitSizes(N, P);
    if (sizes[0] > maxSize || sizes[sizes.length - 1] < 2) continue;
    all.push(evalPlan(sizes, B, minutes, w, l, thirds, extra));
  }
  let good = all.filter(p => !p.small);
  if (good.length < 3) good = good.concat(all.filter(p => p.small).slice(0, 3 - good.length));
  good.sort((a, b) => a.score - b.score);
  return good;
}

/** Speelvolgorde van een poule (round robin) met eerlijk roulerende teller uit dezelfde poule */
export function poolSchedule(pids: string[]): { a: string; b: string; t: string | null }[] {
  const n = pids.length; if (n < 2) return [];
  const pairs: [number, number][] = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  const last = new Array(n).fill(-9), games = new Array(n).fill(0), order: [number, number][] = [];
  while (pairs.length) {
    const t = order.length; let bk = 0, bs = -Infinity;
    pairs.forEach(([a, b], k) => {
      const ra = t - last[a], rb = t - last[b];
      const s = Math.min(ra, rb, 3) * 1000 - (games[a] + games[b]) * 20 + Math.min(ra + rb, 30);
      if (s > bs) { bs = s; bk = k; }
    });
    const [a, b] = pairs.splice(bk, 1)[0]; order.push([a, b]); last[a] = last[b] = t; games[a]++; games[b]++;
  }
  const cnt = new Array(n).fill(0); let prev = -1;
  const tel: (number | null)[] = order.map(([a, b], k) => {
    const nx = order[k + 1] || [];
    const key = (x: number) => cnt[x] * 100 + (x === prev ? 10 : 0) + (nx.includes(x) ? 5 : 0) + x * 0.001;
    const cand = range(n).filter(x => x !== a && x !== b).sort((x, y) => key(x) - key(y));
    let t: number | null = null; if (cand.length) { t = cand[0]; cnt[t]++; prev = t; }
    return t;
  });
  // eerlijk maken: tellerbeurten verschuiven (via ketens) tot het verschil hoogstens 1 is
  if (n >= 3) {
    for (let guard = 0; guard < 200; guard++) {
      const mx = Math.max(...cnt), mn = Math.min(...cnt); if (mx - mn <= 1) break;
      const from = cnt.indexOf(mx);
      // BFS over spelers: van speler x kan een beurt naar y als er een wedstrijd is waar x telt en y niet speelt
      const par = new Array(n).fill(-2), viaM = new Array(n).fill(-1), q = [from]; par[from] = -1; let goal = -1;
      while (q.length && goal < 0) {
        const x = q.shift() as number;
        for (let k = 0; k < order.length && goal < 0; k++) {
          if (tel[k] !== x) continue;
          for (let y = 0; y < n; y++) {
            if (par[y] !== -2 || order[k].includes(y)) continue;
            par[y] = x; viaM[y] = k;
            if (cnt[y] <= mx - 2) { goal = y; break; }
            q.push(y);
          }
        }
      }
      if (goal < 0) break;
      cnt[from]--; cnt[goal]++;
      for (let y = goal; par[y] !== -1; y = par[y]) tel[viaM[y]] = y;
    }
  }
  return order.map(([a, b], k) => ({ a: pids[a], b: pids[b], t: tel[k] == null ? null : pids[tel[k] as number] }));
}

/**
 * Wie gaat waarheen (v2): per poule plaats 1 t/m wVoor(grootte) naar de winnaarsronde. Met `aanvullen` wordt de
 * winnaarsronde aangevuld tot de volgende macht van 2 met de beste volgende nummers: eerst alle nummers w+1 (als
 * die allemaal passen), dan w+2, enz. Past een groep maar deels, dan beslist de sterkte uit de poule-uitslagen
 * (deelnemerSterkte); zonder uitslagen kiest de tafel (`aanvulKeuze`). De verliezersronde krijgt de plaatsen erna,
 * zonder wie is aangevuld.
 * `kiezen` is gezet als de tafel nog moet kiezen: `aantal` uit `kandidaten`.
 */
export function doorgang(st: Stand, sterkte?: Record<string, number> | null): {
  W: Deelname[]; L: Deelname[]; aangevuld: string[];
  kiezen: { aantal: number; kandidaten: Deelname[] } | null;
  gekozenUit: { aantal: number; kandidaten: Deelname[] } | null;   // de tafel heeft gekozen (keuze blijft te wijzigen)
} {
  const s = st.settings, extra: DoorgangExtra = { doorPerGrootte: s.doorPerGrootte, aanvullen: s.aanvullen };
  const W: Deelname[] = [], kandidaat: Deelname[] = [];
  st.pools.forEach((p, pi) => {
    const w = wVoor(p.players.length, s.wCount, extra);
    p.ranking.forEach((pid, k) => { const place = k + 1; (place <= w ? W : kandidaat).push({ pid, pool: pi, place }); });
  });
  const aangevuld: string[] = []; let kiezen: { aantal: number; kandidaten: Deelname[] } | null = null, gekozenUit: { aantal: number; kandidaten: Deelname[] } | null = null;
  if (s.aanvullen && W.length >= 2 && nextPow2(W.length) !== W.length) {
    let nodig = nextPow2(W.length) - W.length;
    // groepen: eerst iedereen die net niet door was (plaats w+1 in zijn poule), dan w+2, ...
    const wPer = st.pools.map(p => wVoor(p.players.length, s.wCount, extra));
    const groepen = new Map<number, Deelname[]>();
    for (const d of kandidaat) { const k = d.place - wPer[d.pool]; groepen.set(k, [...(groepen.get(k) ?? []), d]); }
    for (const k of [...groepen.keys()].sort((a, b) => a - b)) {
      if (nodig <= 0) break;
      const g = groepen.get(k)!;
      if (g.length <= nodig) { g.forEach(d => aangevuld.push(d.pid)); nodig -= g.length; continue; }
      const keuze = (s.aanvulKeuze ?? []).filter(id => g.some(d => d.pid === id));
      if (keuze.length === nodig) { keuze.forEach(id => aangevuld.push(id)); gekozenUit = { aantal: nodig, kandidaten: g }; }
      else if (sterkte && g.every(d => d.pid in sterkte)) {
        const gs = [...g].sort((a, b) => sterkte[a.pid] - sterkte[b.pid]);
        // gelijke sterkte op de grens: dan kiest de tafel
        if (sterkte[gs[nodig - 1].pid] === sterkte[gs[nodig].pid]) kiezen = { aantal: nodig, kandidaten: g };
        else gs.slice(0, nodig).forEach(d => aangevuld.push(d.pid));
      } else kiezen = { aantal: nodig, kandidaten: g };
      nodig = 0;
    }
  }
  const op = new Set(aangevuld);
  for (const d of kandidaat) if (op.has(d.pid)) W.push(d);
  const L: Deelname[] = [];
  st.pools.forEach((p, pi) => {
    const w = wVoor(p.players.length, s.wCount, extra);
    p.ranking.forEach((pid, k) => { const place = k + 1; if (place > w && !op.has(pid) && (s.lCount < 0 || place <= w + s.lCount)) L.push({ pid, pool: pi, place }); });
  });
  return { W, L, aangevuld, kiezen, gekozenUit };
}

export function qualifiers(pools: Poule[], w: number, l: number): { W: Deelname[]; L: Deelname[] } {
  const W: Deelname[] = [], Lq: Deelname[] = [];
  pools.forEach((p, pi) => p.ranking.forEach((pid, k) => {
    const place = k + 1;
    if (place <= w) W.push({ pid, pool: pi, place });
    else if (l < 0 || place <= w + l) Lq.push({ pid, pool: pi, place });
  }));
  return { W, L: Lq };
}

/* Knock-out schema opbouwen.
   Harde eis: spelers uit dezelfde poule (k stuks) in verschillende delen van het schema
   (k=2: verschillende helften -> pas in de finale; k=3/4: verschillende kwarten; ...).
   Daarna: geen twee 'beste plaatsen' (poulewinnaars) tegen elkaar in ronde 1, vrijlotingen naar
   de best geplaatsten, en beste plaatsen zo goed mogelijk verspreid.
   sterkte (v2, optioneel; zie deelnemerSterkte): bij dezelfde plek gaan vrijlotingen naar de sterkste poule-uitslag.
   Zonder sterkte (of bij gelijke sterkte) beslist het lot. */
export function buildBracket(ents: Deelname[], rnd?: Rnd, budget?: number, sterkte?: Record<string, number> | null): { size: number; slots: (string | null)[]; cost: number } {
  rnd = rnd || Math.random; budget = budget || 300;
  const rang = ents.map(e => sterkte && e.pid in sterkte ? sterkte[e.pid] : 0);
  const M = ents.length;
  if (M < 2) return { size: M, slots: ents.map(e => e.pid), cost: 0 };
  const S = nextPow2(M), R = log2(S), order = seedOrder(S);
  const place = ents.map(e => e.place), top = Math.min(...place);
  const byPool: Record<number, number[]> = {}; ents.forEach((e, i) => (byPool[e.pool] = byPool[e.pool] || []).push(i));
  const groups = Object.values(byPool).filter(g => g.length > 1).map(g => ({ m: g, minR: Math.max(1, R - Math.ceil(Math.log2(g.length)) + 1) }));
  const tiers: Record<number, number[]> = {}; ents.forEach((e, i) => (tiers[e.place] = tiers[e.place] || []).push(i));
  const tierKeys = Object.keys(tiers).map(Number).sort((a, b) => a - b);
  const slotOf = new Array(M), slots = new Array(S), bye = new Array(M);
  function cost() {
    let hard = 0, med = 0, soft = 0;
    for (const g of groups) {
      const m = g.m;
      for (let a = 0; a < m.length; a++) for (let b = a + 1; b < m.length; b++) {
        const r = meetRound(slotOf[m[a]], slotOf[m[b]]); if (r < g.minR) hard += (g.minR - r) * (g.minR - r);
      }
    }
    bye.fill(false); const holders: number[] = [];
    for (let k = 0; k < S; k += 2) {
      const x = slots[k], y = slots[k + 1];
      if (x >= 0 && y >= 0) { if (place[x] === top && place[y] === top) med++; else if (place[x] === place[y]) soft += 2; }
      else { const h = x >= 0 ? x : y; bye[h] = true; holders.push(h); }
    }
    let zwak = 0;
    for (const h of holders) for (let i = 0; i < M; i++) if (!bye[i]) { if (place[i] < place[h]) med++; else if (place[i] === place[h] && rang[i] < rang[h]) zwak++; }
    for (let d = 1; d < R; d++) {
      const sh = R - d, cnt = new Array(1 << d).fill(0);
      for (let i = 0; i < M; i++) if (place[i] === top) cnt[slotOf[i] >> sh]++;
      for (const c of cnt) soft += c * c;
    }
    return hard * 1e9 + med * 1e5 + zwak * 1e4 + soft;
  }
  function swap(i: number, j: number) { const a = slotOf[i], b = slotOf[j]; slotOf[i] = b; slotOf[j] = a; slots[a] = j; slots[b] = i; }
  const deadline = Date.now() + budget; let best: number[] | null = null, bestCost = Infinity;
  for (let att = 0; att < 80; att++) {
    const seq: number[] = []; for (const t of tierKeys) seq.push(...shuffle(tiers[t], rnd));
    slots.fill(-1);
    for (let s = 0; s < S; s++) { const sd = order[s]; if (sd <= M) { slots[s] = seq[sd - 1]; slotOf[seq[sd - 1]] = s; } }
    let cur = cost(), improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) {
        swap(i, j); const c = cost();
        if (c < cur) { cur = c; improved = true; } else swap(i, j);
      }
      if (att > 0 && Date.now() > deadline) break;
    }
    if (cur < bestCost) { bestCost = cur; best = slots.slice(); }
    if (bestCost < (sterkte ? 1e4 : 1e5) && att >= 3) break;
    if (Date.now() > deadline) break;
  }
  return { size: S, slots: (best as number[]).map(i => i >= 0 ? ents[i].pid : null), cost: bestCost };
}

export type Rapport = {
  size: number; M: number; byes: string[]; problems: { a: string; b: string; pool: number; r: number; minR: number }[];
  earliest: number | null; ideal: number | null; r1Top: number; r1TopAvoidable: boolean; top: number | null; maxK: number; ok: boolean;
};
export function bracketReport(br: Schema): Rapport {
  const rep: Rapport = { size: br.size, M: br.ent.length, byes: [], problems: [], earliest: null, ideal: null, r1Top: 0, r1TopAvoidable: true, top: null, maxK: 0, ok: true };
  if (br.size < 2) return rep;
  const R = log2(br.size), pos: Record<string, number> = {};
  br.slots.forEach((p, s) => { if (p != null) pos[p] = s; });
  rep.top = Math.min(...br.ent.map(e => e.place));
  const byPool: Record<number, string[]> = {}; br.ent.forEach(e => (byPool[e.pool] = byPool[e.pool] || []).push(e.pid));
  let earliest = Infinity, ideal = Infinity;
  for (const pool in byPool) {
    const g = byPool[pool]; if (g.length < 2) continue;
    rep.maxK = Math.max(rep.maxK, g.length);
    const minR = Math.max(1, R - Math.ceil(Math.log2(g.length)) + 1); ideal = Math.min(ideal, minR);
    for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) {
      const r = meetRound(pos[g[a]], pos[g[b]]); earliest = Math.min(earliest, r);
      if (r < minR) rep.problems.push({ a: g[a], b: g[b], pool: +pool, r, minR });
    }
  }
  rep.earliest = earliest === Infinity ? null : earliest; rep.ideal = ideal === Infinity ? null : ideal;
  const topCount = br.ent.filter(e => e.place === rep.top).length;
  for (let k = 0; k < br.size; k += 2) {
    const x = br.slots[k], y = br.slots[k + 1];
    if (x != null && y != null) { const ex = br.ent.find(e => e.pid === x) as Deelname, ey = br.ent.find(e => e.pid === y) as Deelname; if (ex.place === rep.top && ey.place === rep.top) rep.r1Top++; }
    else rep.byes.push((x != null ? x : y) as string);
  }
  rep.r1TopAvoidable = topCount <= br.size / 2;
  rep.ok = rep.problems.length === 0;
  return rep;
}

/* ---------- Knock-out: afgeleide toestand ---------- */
export function koResolve(st: Stand): Afgeleid {
  const ko = st.ko, map: Record<string, Wedstrijd> = {}, list: Wedstrijd[] = [];
  if (!ko) return { map, list };
  function add(d: Omit<Wedstrijd, "meta" | "ready" | "winner" | "loser" | "status"> & Partial<Wedstrijd>) {
    const w = d as Wedstrijd;
    const m = (ko as KnockOut).m[w.id] || {}; w.meta = m;
    const a = w.players[0], b = w.players[1];
    if (w.r === 0 && !w.third && ((a == null) !== (b == null))) { w.bye = true; w.ready = false; w.winner = a != null ? a : b; w.loser = null; w.status = "bye"; }
    else if (a != null && b != null) {
      w.ready = true; w.winner = (m.winner === a || m.winner === b) ? m.winner : null;
      w.loser = w.winner ? (w.winner === a ? b : a) : null;
      w.status = w.winner ? "gespeeld" : (m.board ? "bord" : "gereed");
    } else { w.ready = false; w.winner = null; w.loser = null; w.status = "wacht"; }
    map[w.id] = w; list.push(w);
  }
  for (const key of ["W", "L"] as const) {
    const br = ko.brackets[key]; if (!br || br.size < 2) continue;
    const R = log2(br.size);
    for (let r = 0; r < R; r++) {
      const n = br.size >> (r + 1);
      for (let i = 0; i < n; i++) {
        let a: string | null | undefined, b: string | null | undefined;
        if (r === 0) { a = br.slots[2 * i]; b = br.slots[2 * i + 1]; }
        else { a = map[key + ":" + (r - 1) + ":" + (2 * i)].winner; b = map[key + ":" + (r - 1) + ":" + (2 * i + 1)].winner; }
        add({ id: key + ":" + r + ":" + i, br: key, r, i, R, size: br.size, third: false, players: [a == null ? null : a, b == null ? null : b] });
      }
    }
    if (br.third && R >= 2) {
      const s0 = map[key + ":" + (R - 2) + ":0"], s1 = map[key + ":" + (R - 2) + ":1"];
      if (!s0.bye && !s1.bye) add({ id: key + ":T", br: key, r: R - 1, i: 1, R, size: br.size, third: true, players: [s0.loser, s1.loser] });
    }
  }
  return { map, list };
}
export function koDependents(res: Afgeleid, d: Wedstrijd): Wedstrijd[] {
  const out: Wedstrijd[] = []; if (d.third) return out;
  if (d.r < d.R - 1) out.push(res.map[d.br + ":" + (d.r + 1) + ":" + (d.i >> 1)]);
  if (d.r === d.R - 2 && res.map[d.br + ":T"]) out.push(res.map[d.br + ":T"]);
  return out.filter(Boolean);
}
export const koCanEdit = (res: Afgeleid, d: Wedstrijd | undefined): boolean => !!(d && d.ready && !d.bye && koDependents(res, d).every(x => !x.winner));
export function koPrio(a: Wedstrijd, b: Wedstrijd): number {
  const ra = a.third ? 1.5 : a.R - a.r, rb = b.third ? 1.5 : b.R - b.r;
  return (rb - ra) || (a.i - b.i) || (a.br < b.br ? -1 : a.br > b.br ? 1 : 0);
}
/** spelers die nog een wedstrijd moeten spelen */
export function pendingSet(_st: Stand, res: Afgeleid): Set<string> {
  const s = new Set<string>();
  for (const d of res.list) if (!d.winner && !d.bye) d.players.forEach(p => { if (p != null) s.add(p); });
  return s;
}
export function tellerCounts(st: Stand): Record<string, number> {
  const c: Record<string, number> = {}; if (!st.ko) return c;
  for (const id in st.ko.m) { const m = st.ko.m[id]; if (m.teller && (m.board || m.winner)) c[m.teller] = (c[m.teller] || 0) + 1; }
  return c;
}
/** spelers die nu spelen of tellen op een bord */
export function busySet(st: Stand, res: Afgeleid, except: string | null): Set<string> {
  const s = new Set<string>();
  for (const b of (st.ko as KnockOut).boards) {
    if (!b.matchId || b.matchId === except) continue;
    const d = res.map[b.matchId]; if (!d) continue;
    d.players.forEach(p => { if (p) s.add(p); });
    const m = (st.ko as KnockOut).m[b.matchId]; if (m && m.teller) s.add(m.teller);
  }
  return s;
}
export function lastLoser(res: Afgeleid, b: Bord): string | null {
  const prev = b.log[b.log.length - 1]; const d = prev && res.map[prev];
  return d ? d.loser : null;
}
/* TELLER-REGEL: verliezer van de vorige wedstrijd op hetzelfde bord.
   Anders: een uitgeschakelde speler (minst vaak geteld), anders een wachtende speler. */
export function suggestTeller(st: Stand, res: Afgeleid, d: Wedstrijd, b: Bord, busy: Set<string>): { pid: string | null; rule: boolean; why: string } {
  const ko = st.ko as KnockOut, inM = new Set(d.players.filter(p => p != null));
  const prev = b.log[b.log.length - 1]; let note = "";
  if (prev && res.map[prev] && res.map[prev].loser) {
    const los = res.map[prev].loser as string;
    if (!inM.has(los) && !busy.has(los)) return { pid: los, rule: true, why: "Verliezer vorige wedstrijd op dit bord" };
    note = inM.has(los) ? "Vorige verliezer speelt deze wedstrijd zelf" : "Vorige verliezer is elders bezig";
  } else if (!prev) note = "Eerste wedstrijd op dit bord";
  else note = "Geen verliezer bekend van vorige wedstrijd";
  const pending = pendingSet(st, res), cnt = tellerCounts(st);
  const reserved = new Set<string>();
  for (const o of ko.boards) if (o.n !== b.n && !o.matchId && !o.off) { const l = lastLoser(res, o); if (l) reserved.add(l); }
  const queue = res.list.filter(x => x.status === "gereed").sort(koPrio), qpos: Record<string, number> = {};
  queue.forEach((x, k) => x.players.forEach(p => { if (p != null && !(p in qpos)) qpos[p] = queue.length - k; }));
  const cands = st.players.filter(p => !inM.has(p.id) && !busy.has(p.id));
  const key = (p: Speler) => [pending.has(p.id) ? 1 : 0, reserved.has(p.id) ? 1 : 0, cnt[p.id] || 0, qpos[p.id] || 0];
  cands.sort((x, y) => { const a = key(x), c = key(y); for (let k = 0; k < a.length; k++) if (a[k] !== c[k]) return a[k] - c[k]; return x.name.localeCompare(y.name); });
  const best = cands[0];
  return { pid: best ? best.id : null, rule: false, why: note + (best ? (pending.has(best.id) ? " – voorstel: speler die nog moet spelen" : " – voorstel: uitgeschakelde speler") : " – geen teller beschikbaar") };
}
export function koRefresh(st: Stand): void {
  const ko = st.ko; if (!ko) return;
  const meta = (id: string) => (ko.m[id] = ko.m[id] || {});
  let res = koResolve(st);
  // 1. borden opschonen
  for (const b of ko.boards) {
    if (!b.matchId) continue;
    const d = res.map[b.matchId];
    if (!d || d.winner || !d.ready || b.off) {
      if (d && d.winner && !b.log.includes(b.matchId)) b.log.push(b.matchId);
      const m = ko.m[b.matchId];
      if (m) { m.board = null; m.slip = false; m.playing = false; if (!m.winner && m.tellerAuto !== false) m.teller = null; }
      b.matchId = null;
    }
  }
  for (const id in ko.m) {
    const m = ko.m[id];
    if (m.board) { const b = ko.boards.find(x => x.n === m.board); if (!b || b.matchId !== id) { m.board = null; m.slip = false; m.playing = false; } }
  }
  res = koResolve(st);
  // 2. tellers van toegewezen wedstrijden bijwerken (eerst de regel, dan de rest)
  for (const pass of [1, 2]) {
    for (const b of ko.boards) {
      if (!b.matchId) continue;
      const d = res.map[b.matchId], m = meta(d.id);
      if (m.tellerAuto === false) { if (m.teller && !d.players.includes(m.teller)) continue; m.tellerAuto = true; }
      const busy = busySet(st, res, d.id), s = suggestTeller(st, res, d, b, busy);
      if (pass === 1) { if (s.rule) { m.teller = s.pid; m.tellerRule = true; m.tellerWhy = s.why; } continue; }
      if (s.rule) continue;
      const valid = m.teller && !d.players.includes(m.teller) && !busy.has(m.teller);
      if (m.tellerRule || !valid) { m.teller = s.pid; m.tellerRule = false; m.tellerWhy = s.why; }
    }
  }
  // 3. vrije borden vullen
  for (const b of ko.boards) {
    if (b.off || b.matchId) continue;
    const busy = busySet(st, res, null);
    const d = res.list.filter(x => x.status === "gereed").sort(koPrio).find(x => !x.players.some(p => p != null && busy.has(p)));
    if (!d) continue;
    const m = meta(d.id);
    m.board = b.n; m.slip = false; m.playing = false; m.tellerAuto = true;
    b.matchId = d.id; d.status = "bord"; d.meta = m;
    const s = suggestTeller(st, res, d, b, busySet(st, res, d.id));
    m.teller = s.pid; m.tellerRule = s.rule; m.tellerWhy = s.why;
  }
}
export function koSetWinner(st: Stand, id: string, pid: string, nu?: number): true | string {
  const res = koResolve(st), d = res.map[id];
  if (!d || !d.ready || d.bye) return "Deze wedstrijd kan nog niet gespeeld worden.";
  if (!d.players.includes(pid)) return "Ongeldige speler.";
  if (d.winner === pid) return true;
  if (d.winner && !koCanEdit(res, d)) return "Wijzigen kan niet meer: de volgende wedstrijd is al gespeeld.";
  const ko = st.ko as KnockOut;
  const m = ko.m[id] = ko.m[id] || {};
  m.winner = pid; m.playing = false; m.t = nu ?? Date.now();
  if (m.board) {
    const b = ko.boards.find(x => x.n === m.board);
    if (b && b.matchId === id) { b.matchId = null; b.log.push(id); }
    m.playedOn = m.board; m.board = null;
  }
  koRefresh(st); return true;
}
export function koClear(st: Stand, id: string): true | string {
  const res = koResolve(st), d = res.map[id];
  if (!d || !d.winner || d.bye) return "Er is geen uitslag om te wissen.";
  if (!koCanEdit(res, d)) return "Wissen kan niet meer: de volgende wedstrijd is al gespeeld.";
  const ko = st.ko as KnockOut;
  const m = ko.m[id]; m.winner = null;
  if (m.playedOn) {
    const b = ko.boards.find(x => x.n === m.playedOn);
    if (b) { b.log = b.log.filter(x => x !== id); if (!b.matchId && !b.off) { b.matchId = id; m.board = b.n; } }
    m.playedOn = null;
  }
  koRefresh(st); return true;
}
export function koSetTeller(st: Stand, id: string, pid: string | null): true {
  const ko = st.ko as KnockOut;
  const m = ko.m[id] = ko.m[id] || {};
  if (pid == null) { m.tellerAuto = true; m.tellerRule = false; m.teller = null; }
  else { m.teller = pid; m.tellerAuto = false; m.tellerRule = false; m.tellerWhy = "Handmatig gekozen"; }
  koRefresh(st); return true;
}
export function koMoveBoard(st: Stand, id: string, n: number): true | string {
  const ko = st.ko as KnockOut, t = ko.boards.find(b => b.n === n);
  if (!t || t.off || t.matchId) return "Dat bord is niet vrij.";
  const res = koResolve(st), d = res.map[id];
  if (!d || !d.ready || d.winner) return "Deze wedstrijd kan niet verplaatst worden.";
  const m = ko.m[id] = ko.m[id] || {};
  const old = ko.boards.find(b => b.matchId === id); if (old) old.matchId = null;
  t.matchId = id; m.board = n; m.slip = false; m.playing = false;
  if (m.tellerAuto !== false) { m.teller = null; m.tellerRule = false; }
  koRefresh(st); return true;
}
export type SchemaStand = {
  champion: string | null; second: string | null; third: string | null; fourth: string | null;
  done: boolean; played: number; total: number; current: string | null;
};
export function koBracketState(st: Stand, res: Afgeleid, key: SchemaKey): SchemaStand | null {
  const br = st.ko && st.ko.brackets[key]; if (!br) return null;
  if (br.size < 2) return { champion: br.slots[0] || null, second: null, third: null, fourth: null, done: true, played: 0, total: 0, current: null };
  const R = log2(br.size), fin = res.map[key + ":" + (R - 1) + ":0"], th = res.map[key + ":T"];
  const ms = res.list.filter(d => d.br === key && !d.bye);
  const open = ms.filter(d => !d.winner && !d.third);
  const cur = open.length ? Math.min(...open.map(d => d.r)) : null;
  return {
    champion: fin.winner, second: fin.loser, third: th ? th.winner : null, fourth: th ? th.loser : null,
    done: !!fin.winner && (!th || !!th.winner), played: ms.filter(d => d.winner).length, total: ms.length,
    current: cur == null ? (th && !th.winner ? "3e/4e plaats" : null) : roundName(br.size, cur)
  };
}
export function koGenerate(st: Stand, rnd?: Rnd): true | string {
  if (!st.pools.length || st.pools.some(p => p.ranking.length !== p.players.length)) return "Nog niet alle poules zijn afgerond.";
  const s = st.settings, sterkte = deelnemerSterkte(st.pools), q = doorgang(st, sterkte);
  if (q.kiezen) return `Kies eerst wie de winnaarsronde aanvult: ${q.kiezen.aantal} van de ${q.kiezen.kandidaten.length}.`;
  const mk = (key: SchemaKey, title: string, ents: Deelname[], third: boolean): Schema | null => {
    if (!ents.length) return null;
    const b = buildBracket(ents, rnd, undefined, sterkte);
    return { key, title, size: b.size, slots: b.slots, ent: ents, third: !!third };
  };
  st.ko = {
    brackets: { W: mk("W", "Winnaarsronde", q.W, s.thirdW), L: mk("L", "Verliezersronde", q.L, s.thirdL) },
    m: {}, boards: range(Math.max(1, s.boards)).map(i => ({ n: i + 1, matchId: null, log: [], off: false }))
  };
  koRefresh(st); return true;
}
export function koRebuild(st: Stand, key: SchemaKey, rnd?: Rnd): true | string {
  const ko = st.ko as KnockOut, br = ko.brackets[key]; if (!br) return "Geen schema.";
  const res = koResolve(st);
  if (res.list.some(d => d.br === key && d.winner && !d.bye)) return "Er zijn al uitslagen in dit schema.";
  const b = buildBracket(br.ent, rnd, undefined, deelnemerSterkte(st.pools)); br.size = b.size; br.slots = b.slots;
  for (const id in ko.m) if (id.startsWith(key + ":")) delete ko.m[id];
  for (const bd of ko.boards) if (bd.matchId && bd.matchId.startsWith(key + ":")) bd.matchId = null;
  koRefresh(st); return true;
}
export function koSetBoards(st: Stand, B: number): true | string {
  const ko = st.ko; if (!ko) return true;
  while (ko.boards.length < B) ko.boards.push({ n: ko.boards.length + 1, matchId: null, log: [], off: false });
  while (ko.boards.length > B) {
    const last = ko.boards[ko.boards.length - 1];
    if (last.matchId) return "Bord " + last.n + " is nog in gebruik.";
    ko.boards.pop();
  }
  koRefresh(st); return true;
}

/* =====================================================================
   Stand en acties (zoals de knoppen van de offline app ze uitvoeren)
   ===================================================================== */
export const FASE_NR: Record<Fase, number> = { register: 0, pools: 1, poolplay: 2, knockout: 3 };
export const STANDAARD_INSTELLINGEN: Instellingen = {
  boards: 4, minutes: 10, wCount: 2, lCount: 2, thirdW: false, thirdL: false, bestOfPool: 3, bestOfKO: 3, bestOfFinal: 5, slipStats: true,
};
export function nieuweStand(naam = "Darttoernooi", nu = Date.now()): Stand {
  return { v: 1, name: naam, phase: "register", created: nu, seq: 1, players: [], settings: { ...STANDAARD_INSTELLINGEN }, plan: null, pools: [], ko: null };
}
export function isGeldigeStand(s: unknown): s is Stand {
  const x = s as Stand;
  return !!x && typeof x === "object" && x.v === 1 && Array.isArray(x.players) && (x.phase in FASE_NR);
}
export function normaliseer(s: Stand): Stand {
  const f = nieuweStand();
  s.settings = Object.assign(f.settings, s.settings || {});
  if (!Array.isArray(s.pools)) s.pools = [];
  s.pools.forEach(p => { if (!Array.isArray(p.ranking)) p.ranking = []; });
  if (!s.seq) s.seq = s.players.length + 1;
  if (!s.name) s.name = f.name;
  return s;
}
export const normNaam = (s: string): string => String(s).trim().replace(/\s+/g, " ").toLowerCase();
export const pouleAf = (p: Poule): boolean => p.players.length > 0 && p.ranking.length === p.players.length;
export const schemaTitel = (k: SchemaKey): string => (k === "W" ? "Winnaarsronde" : "Verliezersronde");
export const wedstrijdLabel = (d: Wedstrijd): string => schemaTitel(d.br) + " – " + (d.third ? "Wedstrijd om 3e/4e plaats" : roundName(d.size, d.r));
export function spelerNaam(st: Stand, id: string | null | undefined): string {
  if (id == null) return "—"; const p = st.players.find(x => x.id === id); return p ? p.name : "?";
}
export const tellerNaam = (st: Stand, id: string | null | undefined): string => (id == null ? "geen vrije speler (zelf regelen)" : spelerNaam(st, id));
/** Herkomst in het knock-outschema, bijv. "1A" (poulewinnaar poule A). */
export function herkomst(st: Stand, pid: string | null | undefined): string {
  if (!st.ko || pid == null) return "";
  for (const k of ["W", "L"] as const) {
    const br = st.ko.brackets[k]; if (!br) continue;
    const e = br.ent.find(x => x.pid === pid); if (e) return e.place + (st.pools[e.pool] ? st.pools[e.pool].name : "");
  }
  return "";
}
export function koKlaar(st: Stand): boolean {
  if (!st.ko) return false;
  const res = koResolve(st);
  return (["W", "L"] as const).every(k => { const bs = koBracketState(st, res, k); return !bs || bs.done; });
}
export function poulesLoten(s: Stand, sizes: number[], rnd?: Rnd): void {
  const ids = shuffle(s.players.map(p => p.id), rnd);
  const boards = assignBoards(sizes, s.settings.boards);
  let k = 0;
  s.pools = sizes.map((n, i) => ({ name: poolName(i), board: boards[i], players: ids.slice(k, k += n), ranking: [] }));
}
export const pouleVan = (s: Stand, pid: string): number => s.pools.findIndex(p => p.players.includes(pid));
export function spelerVerplaatsen(s: Stand, pid: string, naar: number): ActieUitkomst {
  const from = pouleVan(s, pid);
  if (from < 0 || from === naar) return false;
  if (s.pools[from].players.length <= 2) return "Een poule moet minstens 2 spelers houden.";
  const f = s.pools[from], t = s.pools[naar];
  f.players = f.players.filter(x => x !== pid); t.players.push(pid); f.ranking = []; t.ranking = [];
  return true;
}
export function spelersWisselen(s: Stand, a: string, b: string): ActieUitkomst {
  const pa = pouleVan(s, a), pb = pouleVan(s, b);
  if (pa < 0 || pb < 0 || pa === pb) return false;
  const A = s.pools[pa], B = s.pools[pb];
  A.players[A.players.indexOf(a)] = b; B.players[B.players.indexOf(b)] = a; A.ranking = []; B.ranking = [];
  return true;
}
/** Eindstand aantikken: speler op de volgende plaats zetten, of (nogmaals tikken) terugzetten. */
export function plaatsTikken(s: Stand, i: number, pid: string): ActieUitkomst {
  const q = s.pools[i]; if (!q || s.phase !== "poolplay") return false;
  const k = q.ranking.indexOf(pid);
  if (k >= 0) { q.ranking.splice(k, 1); return true; }
  q.ranking.push(pid);
  if (q.ranking.length === q.players.length - 1) q.ranking.push(q.players.find(x => !q.ranking.includes(x)) as string);
  return true;
}
/** v2: aangetikt aan de wedstrijdtafel → de eindstand is "handmatig" en gaat vóór de berekende stand. */
export function plaatsTikkenHandmatig(s: Stand, i: number, pid: string): ActieUitkomst {
  const r = plaatsTikken(s, i, pid);
  if (r === true) s.pools[i].rankingBron = "handmatig";
  return r;
}
/** Aantal borden wijzigen (zoals de +/− knop in de offline app). */
export function bordenZetten(s: Stand, v: number): ActieUitkomst {
  s.settings.boards = v;
  if (s.phase === "pools" && s.pools.length) { const b = assignBoards(s.pools.map(p => p.players.length), v); s.pools.forEach((p, i) => p.board = b[i]); }
  else s.pools.forEach(p => { if (p.board > v) p.board = ((p.board - 1) % v) + 1; });
  if (s.ko) return koSetBoards(s, v);
  return true;
}

/* ---------- eindresultaten (voor de historie) ---------- */
export type EindResultaat = {
  pid: string; poule: string | null; poule_bord: number | null; poule_plek: number | null;
  ronde: "WR" | "VR" | null; bereikt: string | null; eindplaats: number | null;
};
/** Per speler: poule, plek in de poule en hoe ver hij kwam in de knock-out. */
export function eindresultaten(st: Stand): EindResultaat[] {
  const res = koResolve(st);
  const uit: Record<string, EindResultaat> = {};
  for (const p of st.players) uit[p.id] = { pid: p.id, poule: null, poule_bord: null, poule_plek: null, ronde: null, bereikt: null, eindplaats: null };
  st.pools.forEach(p => p.players.forEach(pid => {
    const r = uit[pid]; if (!r) return;
    r.poule = p.name; r.poule_bord = p.board;
    const k = p.ranking.indexOf(pid); r.poule_plek = k >= 0 ? k + 1 : null;
  }));
  if (st.ko) {
    for (const k of ["W", "L"] as const) {
      const br = st.ko.brackets[k]; if (!br) continue;
      const ronde = k === "W" ? "WR" : "VR";
      const bs = koBracketState(st, res, k);
      for (const e of br.ent) {
        const r = uit[e.pid]; if (!r) continue;
        r.ronde = ronde;
        if (br.size < 2) { r.bereikt = "Winnaar"; r.eindplaats = 1; continue; }
        // verste wedstrijd die deze speler verloor
        const verloren = res.list.find(d => d.br === k && !d.third && d.loser === e.pid);
        if (bs && bs.champion === e.pid) { r.bereikt = "Winnaar"; r.eindplaats = 1; }
        else if (verloren) {
          r.bereikt = roundName(br.size, verloren.r);
          r.eindplaats = verloren.r === verloren.R - 1 ? 2 : (br.size >> (verloren.r + 1)) + 1;
        } else {
          const open = res.list.filter(d => d.br === k && !d.third && d.players.includes(e.pid));
          const verst = open.sort((a, b) => b.r - a.r)[0];
          r.bereikt = verst ? roundName(br.size, verst.r) : null;
        }
        if (bs && bs.third === e.pid) { r.bereikt = "3e plaats"; r.eindplaats = 3; }
        if (bs && bs.fourth === e.pid) { r.bereikt = "4e plaats"; r.eindplaats = 4; }
      }
    }
  }
  return Object.values(uit);
}
