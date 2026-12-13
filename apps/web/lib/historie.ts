export type Resultaat = {
  toernooi_id: string;
  persoon_id: string;
  poule: string | null;
  poule_bord: number | null;
  poule_plek: number | null;
  ronde: "WR" | "VR" | null;
  bereikt: string | null;
  eindplaats: number | null;
};

export const RONDE_NAAM = { WR: "Winnaarsronde", VR: "Verliezersronde" } as const;

/** Korte omschrijving van een resultaat, bijv. "Winnaar WR" of "Halve finale VR" of "Poule (3e)". */
export function resultaatTekst(r: Pick<Resultaat, "ronde" | "bereikt" | "eindplaats" | "poule_plek">): string {
  if (!r.ronde) return r.poule_plek ? `Poule (${r.poule_plek}e)` : "Poule";
  if (r.eindplaats === 1) return `Winnaar ${r.ronde}`;
  return `${r.bereikt ?? "Deelname"} ${r.ronde}`;
}

/** Sorteerwaarde: lager = beter (WR boven VR, dan eindplaats). */
export function resultaatScore(r: Pick<Resultaat, "ronde" | "eindplaats" | "poule_plek">): number {
  const basis = r.ronde === "WR" ? 0 : r.ronde === "VR" ? 100 : 200;
  return basis + (r.eindplaats ?? 50) + (r.ronde ? 0 : (r.poule_plek ?? 0) / 100);
}
