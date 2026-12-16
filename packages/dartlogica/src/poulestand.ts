/*
 * Poules met uitslagen (v2, scoren op de tablet).
 *
 * De uitslag van een poulewedstrijd staat in de stand, in het optionele veld `pools[i].uitslagen` (per
 * wedstrijdnummer in `poolSchedule`). Daaruit volgt:
 *  - welke poulewedstrijd een bord nu speelt (de eerste zonder uitslag, zie bord.ts);
 *  - de poulestand: eerst punten (1 per gewonnen wedstrijd), dan de tiebreakers in de ingestelde volgorde;
 *  - de eindstand (`ranking`) zodra alle wedstrijden gespeeld zijn, met `rankingBron: "auto"`.
 * Tikt de wedstrijdtafel de eindstand zelf aan, dan is die "handmatig" en wint die altijd.
 *
 * Alles is puur rekenwerk op de stand: de wedstrijdtafel, de server (bevestigen op de tablet) en de tests
 * rekenen met dezelfde functies.
 */
import { poolSchedule, type Poule, type PouleUitslag, type Stand, type Tiebreaker } from "./index.ts";

export type { PouleUitslag, Tiebreaker };

export const STANDAARD_TIEBREAKERS: Tiebreaker[] = ["saldo", "onderling", "gemiddelde", "legs"];
export const TIEBREAKER_LABEL: Record<Tiebreaker, string> = {
  saldo: "Legsaldo",
  onderling: "Onderling resultaat",
  gemiddelde: "Gemiddelde",
  legs: "Meeste gewonnen legs",
};
const ALLE: Tiebreaker[] = ["saldo", "onderling", "gemiddelde", "legs"];

/** Geldige tiebreakers uit de instellingen (onbekende of dubbele eruit); leeg of ontbrekend = standaard. */
export function tiebreakersVan(st: Pick<Stand, "settings">): Tiebreaker[] {
  const t = st.settings?.tiebreakers;
  if (!Array.isArray(t) || t.length === 0) return [...STANDAARD_TIEBREAKERS];
  return [...new Set(t.filter((x): x is Tiebreaker => ALLE.includes(x as Tiebreaker)))];
}

export const pouleSleutel = (poule: string, nr: number): string => `P:${poule}:${nr}`;
/** "P:A:3" → { poule: "A", nr: 3 }; null als het geen poulesleutel is. */
export function leesPouleSleutel(sleutel: string): { poule: string; nr: number } | null {
  const m = /^P:([^:]+):(\d+)$/.exec(sleutel);
  return m ? { poule: m[1], nr: Number(m[2]) } : null;
}

export type PouleWedstrijd = { nr: number; sleutel: string; a: string; b: string; teller: string | null; uitslag: PouleUitslag | null };

/** Het speelschema van een poule met de uitslagen erbij. Een uitslag telt alleen als de spelers kloppen. */
export function pouleWedstrijden(p: Poule): PouleWedstrijd[] {
  return poolSchedule(p.players).map((g, i) => {
    const u = p.uitslagen?.[String(i + 1)] ?? null;
    const klopt = !!u && ((u.a === g.a && u.b === g.b) || (u.a === g.b && u.b === g.a)) && (u.w === u.a || u.w === u.b);
    return { nr: i + 1, sleutel: pouleSleutel(p.name, i + 1), a: g.a, b: g.b, teller: g.t, uitslag: klopt ? u : null };
  });
}

/** Eerste poulewedstrijd zonder uitslag, of null als alles gespeeld is. */
export const volgendePouleWedstrijd = (p: Poule): PouleWedstrijd | null => pouleWedstrijden(p).find((w) => !w.uitslag) ?? null;

export type PouleRij = {
  id: string; plek: number; gespeeld: number; gewonnen: number; verloren: number; punten: number;
  legsVoor: number; legsTegen: number; saldo: number; gemiddelde: number | null;
};
export type PouleStand = {
  rijen: PouleRij[];          // gesorteerd
  volgorde: string[];         // ids in volgorde van de stand
  gelijk: string[][];         // groepen die ook na alle tiebreakers gelijk staan
  gespeeld: number; totaal: number;
  compleet: boolean;          // alle wedstrijden hebben een uitslag
};

/** Poulestand uit de uitslagen: punten, dan de tiebreakers in volgorde. */
export function pouleStand(p: Poule, tiebreakers: Tiebreaker[] = STANDAARD_TIEBREAKERS): PouleStand {
  const ws = pouleWedstrijden(p);
  const gespeeld = ws.filter((w) => w.uitslag).map((w) => w.uitslag as PouleUitslag);
  const rij = new Map<string, PouleRij & { punt: number; dart: number }>(p.players.map((id) => [id, {
    id, plek: 0, gespeeld: 0, gewonnen: 0, verloren: 0, punten: 0, legsVoor: 0, legsTegen: 0, saldo: 0, gemiddelde: null, punt: 0, dart: 0,
  }]));
  for (const u of gespeeld) {
    for (const [id, voor, tegen, pt, d] of [[u.a, u.la, u.lb, u.pa, u.da], [u.b, u.lb, u.la, u.pb, u.db]] as const) {
      const r = rij.get(id);
      if (!r) continue;
      r.gespeeld++;
      if (u.w === id) { r.gewonnen++; r.punten++; } else r.verloren++;
      r.legsVoor += voor; r.legsTegen += tegen;
      if (typeof pt === "number" && typeof d === "number" && d > 0) { r.punt += pt; r.dart += d; }
    }
  }
  for (const r of rij.values()) {
    r.saldo = r.legsVoor - r.legsTegen;
    r.gemiddelde = r.dart > 0 ? Math.round((r.punt / r.dart) * 3 * 100) / 100 : null;
  }

  // onderling: gewonnen wedstrijden tegen de anderen in de (nog) gelijke groep
  const onderling = (groep: string[]) => {
    const g = new Set(groep);
    const w = new Map(groep.map((id) => [id, 0]));
    for (const u of gespeeld) if (g.has(u.a) && g.has(u.b)) w.set(u.w, (w.get(u.w) ?? 0) + 1);
    return w;
  };
  const waarde = (tb: Tiebreaker, id: string, groep: string[], ond: Map<string, number> | null): number => {
    const r = rij.get(id)!;
    if (tb === "saldo") return r.saldo;
    if (tb === "legs") return r.legsVoor;
    if (tb === "gemiddelde") return r.gemiddelde ?? -1;
    return (ond ?? onderling(groep)).get(id) ?? 0;
  };
  /** Groep (gelijk op alles tot nu toe) verder sorteren met tiebreaker k en verder. */
  const splits = (groep: string[], k: number): string[][] => {
    if (groep.length < 2 || k >= tiebreakers.length) return [groep];
    const tb = tiebreakers[k];
    const ond = tb === "onderling" ? onderling(groep) : null;
    const per = new Map<number, string[]>();
    for (const id of groep) {
      const v = waarde(tb, id, groep, ond);
      per.set(v, [...(per.get(v) ?? []), id]);
    }
    return [...per.entries()].sort((x, y) => y[0] - x[0]).flatMap(([, ids]) => splits(ids, k + 1));
  };
  const perPunten = new Map<number, string[]>();
  for (const id of p.players) {
    const pt = rij.get(id)!.punten;
    perPunten.set(pt, [...(perPunten.get(pt) ?? []), id]);
  }
  const groepen = [...perPunten.entries()].sort((x, y) => y[0] - x[0]).flatMap(([, ids]) => splits(ids, 0));
  const volgorde = groepen.flat();
  const rijen = volgorde.map((id, i) => {
    const { punt: _p, dart: _d, ...r } = rij.get(id)!;
    void _p; void _d;
    return { ...r, plek: i + 1 };
  });
  return {
    rijen, volgorde, gelijk: groepen.filter((g) => g.length > 1),
    gespeeld: gespeeld.length, totaal: ws.length, compleet: ws.length > 0 && gespeeld.length === ws.length,
  };
}

/**
 * Eindstand van poule i automatisch invullen als dat kan: alle wedstrijden gespeeld, geen onbesliste gelijke stand
 * en niet handmatig aangetikt (tenzij `ookHandmatig`). Geeft true als de ranking (opnieuw) gezet is.
 * Kan het niet (nog wedstrijden open, of een gelijke stand), dan wordt een automatische ranking weer leeggemaakt.
 */
export function pouleAutoStand(st: Stand, i: number, ookHandmatig = false): boolean {
  const p = st.pools[i];
  if (!p || st.phase !== "poolplay") return false;
  if (p.rankingBron === "handmatig" && !ookHandmatig) return false;
  const s = pouleStand(p, tiebreakersVan(st));
  if (s.compleet && s.gelijk.length === 0) {
    p.ranking = s.volgorde;
    p.rankingBron = "auto";
    return true;
  }
  if (p.rankingBron === "auto" || ookHandmatig) { p.ranking = []; p.rankingBron = "auto"; }
  return false;
}

/**
 * Sterkte van de deelnemers voor het knock-outschema: alleen gebruikt om spelers met dezelfde plek in hun poule
 * onderling te vergelijken (welke poulewinnaar krijgt een vrijloting). Poules kunnen verschillend groot zijn, dus
 * per gespeelde wedstrijd: eerst winstpercentage, dan legsaldo, dan gemiddelde, dan gewonnen legs.
 * Geeft per deelnemer een rang (0 = sterkst; gelijke waarden dezelfde rang), of null als niet alle poules volledig
 * met uitslagen gespeeld zijn (aangetikte eindstanden, of de offline modus): dan beslist het lot, zoals altijd.
 */
export function deelnemerSterkte(pools: Poule[]): Record<string, number> | null {
  if (!pools.length) return null;
  const sleutels: [string, number[]][] = [];
  for (const p of pools) {
    if (p.players.length < 2) continue;
    const s = pouleStand(p);
    if (!s.compleet) return null;
    for (const r of s.rijen) {
      const n = Math.max(1, r.gespeeld);
      sleutels.push([r.id, [r.gewonnen / n, r.saldo / n, r.gemiddelde ?? -1, r.legsVoor / n]]);
    }
  }
  if (!sleutels.length) return null;
  const vergelijk = (x: number[], y: number[]) => { for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > 1e-9) return y[i] - x[i]; return 0; };
  sleutels.sort((x, y) => vergelijk(x[1], y[1]));
  const rang: Record<string, number> = {};
  sleutels.forEach(([id, k], i) => { rang[id] = i > 0 && vergelijk(sleutels[i - 1][1], k) === 0 ? rang[sleutels[i - 1][0]] : i; });
  return rang;
}

/**
 * Uitslag van een poulewedstrijd vastleggen (bevestigen op de tablet). Controleert dat de wedstrijd in het schema
 * staat met dezelfde spelers en vult daarna de eindstand automatisch als de poule klaar is.
 * Geeft true, of een foutmelding.
 */
export function pouleUitslagZetten(st: Stand, sleutel: string, u: PouleUitslag): true | string {
  if (st.phase !== "poolplay") return "De poulefase is voorbij.";
  const s = leesPouleSleutel(sleutel);
  const i = s ? st.pools.findIndex((p) => p.name === s.poule) : -1;
  if (!s || i < 0) return "Deze poulewedstrijd bestaat niet (meer).";
  const p = st.pools[i];
  const w = pouleWedstrijden(p).find((x) => x.nr === s.nr);
  if (!w || !((u.a === w.a && u.b === w.b) || (u.a === w.b && u.b === w.a))) return "Deze wedstrijd staat niet meer zo in het poule-schema.";
  if (u.w !== u.a && u.w !== u.b) return "De winnaar speelt niet in deze wedstrijd.";
  p.uitslagen = { ...(p.uitslagen ?? {}), [String(s.nr)]: { ...u } };
  pouleAutoStand(st, i);
  return true;
}

/** Uitslag weer weghalen (bijv. aan de wedstrijdtafel). Een automatische eindstand vervalt dan ook. */
export function pouleUitslagWissen(st: Stand, sleutel: string): boolean {
  const s = leesPouleSleutel(sleutel);
  const i = s ? st.pools.findIndex((p) => p.name === s.poule) : -1;
  if (!s || i < 0 || st.phase !== "poolplay") return false;
  const p = st.pools[i];
  if (!p.uitslagen?.[String(s.nr)]) return false;
  const rest = { ...p.uitslagen };
  delete rest[String(s.nr)];
  p.uitslagen = rest;
  pouleAutoStand(st, i);
  return true;
}

/** Tiebreakers wijzigen en de automatische eindstanden opnieuw berekenen. */
export function tiebreakersZetten(st: Stand, t: Tiebreaker[]): boolean {
  const geldig = [...new Set(t.filter((x) => ALLE.includes(x)))];
  if (!geldig.length) return false;
  st.settings.tiebreakers = geldig;
  st.pools.forEach((_, i) => pouleAutoStand(st, i));
  return true;
}

/** Korte uitslagtekst voor schema's: "2–1" (of in sets). */
export function uitslagTekst(u: PouleUitslag, vanuit: string = u.a): string {
  const sets = typeof u.sa === "number" && typeof u.sb === "number" && u.sa + u.sb > 0;
  const [x, y] = sets ? [u.sa as number, u.sb as number] : [u.la, u.lb];
  return vanuit === u.a ? `${x}–${y}` : `${y}–${x}`;
}
