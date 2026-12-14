/*
 * Offline werken en uitwisselen met de offline app.
 *
 * - Verschillen tussen twee standen (klein genoeg om veel offline stappen lokaal te bewaren).
 * - Drieweg-samenvoegen: een offline gemaakte stap (voor → na) toepassen op de stand die intussen
 *   op de server staat. Alleen wat de stap zelf wijzigde wordt overgenomen; heeft een ander apparaat
 *   precies datzelfde gegeven anders gewijzigd, dan is dat een conflict (de stap wordt dan overgeslagen).
 *   Bordtoewijzing en tellers worden daarna opnieuw bepaald (koRefresh), dus botsingen daarin tellen niet.
 * - Back-ups van de offline app lezen en speler-id's vervangen (offline "p1" → persoon-id online).
 */
import { isGeldigeStand, normaliseer, koRefresh, normNaam, type Stand } from "./index.ts";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Pad = (string | number)[];
/** Eén wijziging: waarde op pad zetten, of (weg) de sleutel verwijderen. */
export type Wijziging = { p: Pad; v?: Json; weg?: 1 };

const isObj = (x: unknown): x is Record<string, Json> => !!x && typeof x === "object" && !Array.isArray(x);
const kopie = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

/** Inhoudelijk gelijk (volgorde van sleutels doet er niet toe, zoals bij jsonb). */
export function gelijk(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => gelijk(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => k in b && gelijk(a[k], b[k]));
  }
  return false;
}

/** Wijzigingen om van a naar b te komen. */
export function verschil(a: unknown, b: unknown, pad: Pad = []): Wijziging[] {
  if (gelijk(a, b)) return [];
  if (isObj(a) && isObj(b)) {
    const uit: Wijziging[] = [];
    for (const k of Object.keys(a)) if (a[k] !== undefined && b[k] === undefined) uit.push({ p: [...pad, k], weg: 1 });
    for (const k of Object.keys(b)) if (b[k] !== undefined) uit.push(...verschil(a[k], b[k], [...pad, k]));
    return uit;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    const uit: Wijziging[] = [];
    b.forEach((x, i) => uit.push(...verschil(a[i], x, [...pad, i])));
    return uit;
  }
  return [{ p: pad, v: kopie(b) as Json }];
}

/** Wijzigingen toepassen (op een kopie). */
export function toepassen<T>(a: T, wijzigingen: Wijziging[]): T {
  let uit = kopie(a) as unknown;
  for (const w of wijzigingen) {
    if (!w.p.length) { uit = kopie(w.v); continue; }
    let o = uit as Record<string | number, unknown>;
    for (const k of w.p.slice(0, -1)) {
      if (!o[k] || typeof o[k] !== "object") o[k] = typeof k === "number" ? [] : {};
      o = o[k] as Record<string | number, unknown>;
    }
    const laatste = w.p[w.p.length - 1];
    if (w.weg) delete o[laatste]; else o[laatste] = kopie(w.v);
  }
  return uit as T;
}

/** Velden die koRefresh zelf bepaalt: bij een botsing geldt de serverwaarde en rekent koRefresh opnieuw. */
function afgeleid(pad: Pad): boolean {
  if (pad[0] !== "ko") return false;
  if (pad[1] === "boards") return pad[3] === "matchId" || pad[3] === "log";
  if (pad[1] === "m") return ["board", "teller", "tellerAuto", "tellerRule", "tellerWhy", "slip", "playing"].includes(String(pad[3]));
  return false;
}

class Conflict extends Error { pad: Pad; constructor(pad: Pad) { super("conflict"); this.pad = pad; } }

function drieweg(server: unknown, voor: unknown, na: unknown, pad: Pad): unknown {
  if (gelijk(voor, na)) return server;          // deze stap wijzigde hier niets
  if (gelijk(server, voor)) return kopie(na);   // niemand anders wijzigde hier iets
  if (gelijk(server, na)) return server;        // allebei dezelfde wijziging
  // allebei een nieuw onderdeel toegevoegd (bijv. dezelfde wedstrijd op een bord gezet): per veld samenvoegen
  if (voor === undefined && isObj(server) && isObj(na)) voor = {};
  if (isObj(server) && isObj(voor) && isObj(na)) {
    const uit: Record<string, unknown> = { ...server };
    for (const k of new Set([...Object.keys(voor), ...Object.keys(na)])) {
      const r = drieweg(server[k], voor[k], na[k], [...pad, k]);
      if (r === undefined) delete uit[k]; else uit[k] = r;
    }
    return uit;
  }
  if (Array.isArray(server) && Array.isArray(voor) && Array.isArray(na) && server.length === voor.length && voor.length === na.length) {
    return server.map((x, i) => drieweg(x, voor[i], na[i], [...pad, i]));
  }
  if (afgeleid(pad)) return server;
  throw new Conflict(pad);
}

export type Samenvoeging = { stand: Stand; conflict?: undefined } | { stand?: undefined; conflict: string };

/**
 * Een stap die offline is gemaakt (voor → na) toepassen op de huidige serverstand.
 * Geeft de nieuwe stand, of een conflict (pad van het gegeven waar beide apparaten iets anders deden).
 */
export function samenvoegen(server: Stand | null, voor: Stand | null, na: Stand | null): Samenvoeging {
  if (gelijk(server, voor)) return na ? { stand: kopie(na) } : { conflict: "stand" };
  if (!server || !voor || !na) return { conflict: "stand" };
  let s: unknown;
  try { s = drieweg(server, voor, na, []); } catch (e) {
    if (e instanceof Conflict) return { conflict: e.pad.join(".") || "stand" };
    throw e;
  }
  if (!isGeldigeStand(s)) return { conflict: "stand" };
  const st = normaliseer(kopie(s));
  if (st.ko) {
    // een wedstrijd staat op hoogstens één bord: borden waarvan de wedstrijd elders staat, komen vrij
    for (const b of st.ko.boards) if (b.matchId && st.ko.m[b.matchId]?.board !== b.n) b.matchId = null;
    if (st.phase === "knockout") koRefresh(st);
  }
  return { stand: st };
}

/* ---------- uitwisselen met de offline app ---------- */

/** Back-upbestand van de offline app (of de online export) lezen: {app:"darttoernooi", v:1, state} of een losse stand. */
export function backupLezen(tekst: string): Stand | null {
  let j: unknown;
  try { j = JSON.parse(tekst); } catch { return null; }
  const st = isObj(j) && isObj(j.state) ? j.state : j;
  if (!isGeldigeStand(st)) return null;
  const s = normaliseer(kopie(st) as Stand);
  if (!s.players.every((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.name.trim())) return null;
  return s;
}

/** Dubbele namen (na normaliseren): online is een naam per organisator één persoon. */
export function dubbeleNamen(s: Stand): string[] {
  const gezien = new Map<string, number>();
  s.players.forEach((p) => gezien.set(normNaam(p.name), (gezien.get(normNaam(p.name)) ?? 0) + 1));
  return s.players.filter((p, i) => gezien.get(normNaam(p.name))! > 1 && s.players.findIndex((q) => normNaam(q.name) === normNaam(p.name)) === i).map((p) => p.name);
}

/** Speler-id's vervangen in de hele stand (spelers, poules, knock-outschema's, uitslagen, tellers). */
export function spelersVervangen(st: Stand, nieuw: Record<string, string>): Stand {
  const s = kopie(st);
  const m = (id: string | null | undefined) => (id != null && nieuw[id] !== undefined ? nieuw[id] : id);
  s.players.forEach((p) => { p.id = m(p.id)!; });
  s.pools.forEach((p) => { p.players = p.players.map((x) => m(x)!); p.ranking = p.ranking.map((x) => m(x)!); });
  if (s.ko) {
    for (const k of ["W", "L"] as const) {
      const b = s.ko.brackets[k]; if (!b) continue;
      b.slots = b.slots.map((x) => (x == null ? x : m(x)!));
      b.ent.forEach((e) => { e.pid = m(e.pid)!; });
    }
    for (const id in s.ko.m) {
      const x = s.ko.m[id];
      if (x.winner != null) x.winner = m(x.winner);
      if (x.teller != null) x.teller = m(x.teller);
    }
  }
  return s;
}
