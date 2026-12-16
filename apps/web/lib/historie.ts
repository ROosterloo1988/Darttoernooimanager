export type Resultaat = {
  toernooi_id: string;
  persoon_id: string;
  poule: string | null;
  poule_bord: number | null;
  poule_plek: number | null;
  ronde: "WR" | "VR" | null;
  bereikt: string | null;
  eindplaats: number | null;
  inschrijving_id?: string | null;   // v2: bij koppels het koppel
  team_naam?: string | null;         // v2: bij koppels de teamnaam of "Jan & Piet"
};

/** Resultaatregels per deelnemer: bij koppels de twee spelers samen onder de koppelnaam. */
export function perDeelnemer<R extends Resultaat & { personen: { id: string; naam: string } | null }>(rijen: R[]): (R & { label: string; spelers: { id: string; naam: string }[] })[] {
  const groepen = new Map<string, R[]>();
  for (const r of rijen) {
    const k = r.inschrijving_id ?? r.persoon_id;
    groepen.set(k, [...(groepen.get(k) ?? []), r]);
  }
  return [...groepen.values()].map((g) => ({
    ...g[0],
    label: g[0].team_naam ?? g[0].personen?.naam ?? "?",
    spelers: g.map((r) => ({ id: r.persoon_id, naam: r.personen?.naam ?? "?" })),
  }));
}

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
