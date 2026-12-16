/*
 * Deelnemers: een deelnemer in de toernooistand (`Stand.players`) is een speler óf een koppel.
 *
 * Alle toernooilogica (poules, plaatsing, byes, "zelfde poule pas in de finale", bordtoewijzing, teller-regel)
 * werkt op het deelnemer-id en weet dus niet of het om een speler of een koppel gaat. Bij koppels is het id de
 * inschrijving en staan de twee spelers (persoon-id's) in `leden`. De naam is de teamnaam of "Jan & Piet";
 * dezelfde regel staat in SQL in `_koppel_naam` (supabase/migrations/20261224000100_v2_koppels.sql).
 */
import type { Speler, Stand } from "./index.ts";

export type ToernooiType = "enkel" | "koppels";
export const KOPPEL_TEKEN = " & ";

/** Naam van een koppel: de teamnaam, anders "Jan & Piet". */
export function koppelNaam(team: string | null | undefined, namen: string[]): string {
  const t = (team ?? "").trim().replace(/\s+/g, " ");
  return t || namen.map((n) => n.trim()).filter(Boolean).join(KOPPEL_TEKEN);
}

export const isKoppel = (d: Speler | null | undefined): boolean => !!d && Array.isArray(d.leden) && d.leden.length === 2;

/** Persoon-id's van een deelnemer: de twee spelers van een koppel, of de speler zelf. */
export function ledenVan(st: Stand, id: string | null | undefined): string[] {
  if (id == null) return [];
  const d = st.players.find((p) => p.id === id);
  if (!d) return [];
  return isKoppel(d) ? [...(d.leden as string[])] : [d.id];
}

export const isKoppelStand = (st: Stand): boolean => st.players.length > 0 && st.players.every(isKoppel);

/**
 * Twee spelersnamen uit één naam halen, bijv. uit een back-up van de offline app: "Jan & Piet", "Jan en Piet",
 * "Jan / Piet", "Jan + Piet". Geeft null als het geen twee namen zijn.
 */
export function namenSplitsen(naam: string): [string, string] | null {
  const delen = String(naam).split(/\s*(?:&|\+|\/|\ben\b)\s*/i).map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
  return delen.length === 2 ? [delen[0], delen[1]] : null;
}

/** Woord voor de deelnemers in teksten: "spelers" of "koppels". */
export const deelnemerWoord = (type: ToernooiType, meervoud = true): string =>
  type === "koppels" ? (meervoud ? "koppels" : "koppel") : (meervoud ? "spelers" : "speler");
