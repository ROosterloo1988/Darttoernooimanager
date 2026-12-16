/*
 * Statistieken van gescoorde (tablet)wedstrijden. Pure functies voor server, pagina's en tests.
 *
 * Per wedstrijd komen er regels uit de beurten (`wedstrijdRegels`):
 *  - enkel: één regel per deelnemer, met `persoon` = de speler;
 *  - koppels: één regel per team (`persoon` = null) en één per speler van het koppel.
 * Velden heten zoals de kolommen van `wedstrijd_statistieken`. Gemiddelden en percentages worden pas bij het
 * optellen berekend (`totaal`), zodat optellen over wedstrijden en toernooien klopt.
 *
 * - Gemiddelde: 3-dartgemiddelde = punten / darts × 3 (een bust telt 0 punten en 3 darts).
 * - First 9: de eerste drie beurten van een leg (per speler: zijn eigen eerste drie beurten in die leg).
 * - 180 / 140+ / 100+: 180, 140–179, 100–139.
 * - Checkout-%: uitgegooide legs / darts op dubbel (de tablet vraagt die bij elke uitgooikans).
 * - Kortste leg: minste darts in een gewonnen leg; bij koppels alleen op de teamregel.
 * Handmatig gespeelde wedstrijden hebben geen regels: toon dan "geen statistieken", nooit nullen.
 */
import { vraagDubbel, type X01Toestand } from "./x01.ts";
import type { X01Format } from "./bord.ts";

export type StatRegel = {
  deelnemer: string;
  persoon: string | null;            // null = de teamregel van een koppel
  punten: number; darts: number;
  first9_punten: number; first9_darts: number;
  n180: number; n140: number; n100: number;
  hoogste_finish: number | null;
  checkouts: number; darts_op_dubbel: number;
  kortste_leg: number | null;
  legs_gewonnen: number;
};

export type StatTotaal = {
  wedstrijden: number; legs: number;
  punten: number; darts: number; gemiddelde: number | null;
  first9: number | null;
  n180: number; n140: number; n100: number;
  hoogsteFinish: number | null;
  checkouts: number; dartsOpDubbel: number; checkoutPct: number | null;
  kortsteLeg: number | null;
};

const leeg = (deelnemer: string, persoon: string | null): StatRegel => ({
  deelnemer, persoon, punten: 0, darts: 0, first9_punten: 0, first9_darts: 0, n180: 0, n140: 0, n100: 0,
  hoogste_finish: null, checkouts: 0, darts_op_dubbel: 0, kortste_leg: null, legs_gewonnen: 0,
});

/**
 * Regels voor één wedstrijd uit de toestand van de X01-reducer.
 * `leden` per deelnemer: [id] bij enkel, de twee spelers bij een koppel.
 */
export function wedstrijdRegels(t: X01Toestand, format: X01Format, leden: Record<string, string[]>): StatRegel[] {
  const ids = Object.keys(leden);
  const koppel = (d: string) => (leden[d]?.length ?? 0) === 2;
  // regel per deelnemer (team, of de speler zelf bij enkel) en per speler van een koppel
  const regels = new Map<string, StatRegel>();
  const deelnemerRegel = (d: string) => {
    const k = "d:" + d;
    if (!regels.has(k)) regels.set(k, leeg(d, koppel(d) ? null : d));
    return regels.get(k)!;
  };
  const spelerRegel = (d: string, p: string) => {
    const k = "p:" + d + ":" + p;
    if (!regels.has(k)) regels.set(k, leeg(d, p));
    return regels.get(k)!;
  };
  for (const d of ids) {
    deelnemerRegel(d);
    if (koppel(d)) for (const p of leden[d]) spelerRegel(d, p);
  }

  for (const leg of t.legs) {
    const teller = new Map<StatRegel, number>();        // beurten in deze leg, voor first 9
    for (const b of leg.beurten) {
      const doel = [deelnemerRegel(b.deelnemer)];
      if (koppel(b.deelnemer) && leden[b.deelnemer].includes(b.persoon)) doel.push(spelerRegel(b.deelnemer, b.persoon));
      const telt = b.bust ? 0 : b.score;
      for (const r of doel) {
        r.punten += telt; r.darts += b.dartsTeller;
        const n = teller.get(r) ?? 0;
        if (n < 3) { r.first9_punten += telt; r.first9_darts += b.dartsTeller; }
        teller.set(r, n + 1);
        if (telt === 180) r.n180++; else if (telt >= 140) r.n140++; else if (telt >= 100) r.n100++;
        if (vraagDubbel(b.restVoor, format)) r.darts_op_dubbel += b.uit ? Math.max(1, b.dubbel ?? 1) : (b.dubbel ?? 0);
        if (b.uit) { r.checkouts++; r.hoogste_finish = Math.max(r.hoogste_finish ?? 0, b.restVoor); }
      }
    }
    if (leg.winnaar) {
      const r = deelnemerRegel(leg.winnaar);
      r.legs_gewonnen++;
      const darts = leg.darts[leg.winnaar];
      r.kortste_leg = r.kortste_leg == null ? darts : Math.min(r.kortste_leg, darts);
    }
  }
  return [...regels.values()];
}

const deel = (a: number, b: number, factor: number) => (b ? Math.round((a / b) * factor * 100) / 100 : null);

/** Regels optellen (over wedstrijden, toernooien) tot één totaal met gemiddelden en percentages. */
export function totaal(regels: StatRegel[], wedstrijden?: number): StatTotaal {
  const t = { punten: 0, darts: 0, f9p: 0, f9d: 0, n180: 0, n140: 0, n100: 0, checkouts: 0, dod: 0, legs: 0 };
  let hoogste: number | null = null, kortste: number | null = null;
  for (const r of regels) {
    t.punten += r.punten; t.darts += r.darts; t.f9p += r.first9_punten; t.f9d += r.first9_darts;
    t.n180 += r.n180; t.n140 += r.n140; t.n100 += r.n100; t.checkouts += r.checkouts; t.dod += r.darts_op_dubbel;
    t.legs += r.legs_gewonnen;
    if (r.hoogste_finish != null) hoogste = Math.max(hoogste ?? 0, r.hoogste_finish);
    if (r.kortste_leg != null) kortste = kortste == null ? r.kortste_leg : Math.min(kortste, r.kortste_leg);
  }
  return {
    wedstrijden: wedstrijden ?? regels.length, legs: t.legs,
    punten: t.punten, darts: t.darts, gemiddelde: deel(t.punten, t.darts, 3),
    first9: deel(t.f9p, t.f9d, 3),
    n180: t.n180, n140: t.n140, n100: t.n100,
    hoogsteFinish: hoogste,
    checkouts: t.checkouts, dartsOpDubbel: t.dod, checkoutPct: deel(t.checkouts, t.dod, 100),
    kortsteLeg: kortste,
  };
}

export type RanglijstRegel = { id: string; totaal: StatTotaal };
export type Ranglijst = "gemiddelde" | "first9" | "n180" | "hoogsteFinish" | "checkoutPct" | "kortsteLeg";

export const RANGLIJST_LABEL: Record<Ranglijst, string> = {
  gemiddelde: "Gemiddelde", first9: "First 9", n180: "180's", hoogsteFinish: "Hoogste finish",
  checkoutPct: "Checkout-%", kortsteLeg: "Kortste leg",
};

/**
 * Ranglijst: regels groeperen (standaard per speler, of per deelnemer voor teams) en sorteren.
 * Alleen wie een waarde heeft staat erin; kortste leg = laagste eerst, de rest hoogste eerst.
 * `soort`: "spelers" = regels met een persoon, "teams" = teamregels (persoon null).
 */
export function ranglijst(regels: (StatRegel & { wedstrijd_id?: string })[], op: Ranglijst, soort: "spelers" | "teams" = "spelers"): RanglijstRegel[] {
  const groep = new Map<string, (StatRegel & { wedstrijd_id?: string })[]>();
  for (const r of regels) {
    if ((soort === "spelers") !== (r.persoon != null)) continue;
    const k = soort === "spelers" ? r.persoon! : r.deelnemer;
    if (!groep.has(k)) groep.set(k, []);
    groep.get(k)!.push(r);
  }
  const lijst = [...groep.entries()].map(([id, rs]) => ({
    id, totaal: totaal(rs, new Set(rs.map((r, i) => r.wedstrijd_id ?? String(i))).size),
  }));
  const waarde = (x: RanglijstRegel) => x.totaal[op];
  const laagEerst = op === "kortsteLeg";
  return lijst
    .filter((x) => waarde(x) != null && (op !== "n180" || (waarde(x) as number) > 0))
    .sort((a, b) => (laagEerst ? (waarde(a) as number) - (waarde(b) as number) : (waarde(b) as number) - (waarde(a) as number))
      || ((b.totaal.gemiddelde ?? 0) - (a.totaal.gemiddelde ?? 0)));
}

/** Getal netjes voor de interface: null → "–". */
export function statTekst(v: number | null, soort: "getal" | "gem" | "pct" = "getal"): string {
  if (v == null) return "–";
  if (soort === "gem") return v.toFixed(2).replace(".", ",");
  if (soort === "pct") return v.toFixed(1).replace(".", ",") + "%";
  return String(v);
}
