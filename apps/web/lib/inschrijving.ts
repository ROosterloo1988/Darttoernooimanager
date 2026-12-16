import { koppelNaam } from "@dart/logica/deelnemers";

export type InschrijvingStatus = "aangemeld" | "wachtlijst" | "afgemeld";

/** Speler van een koppel (v2). Een vervangen speler heeft actief_tot. */
export type Lid = { id: string; positie: number; persoon_id: string; aanwezig_op: string | null; actief_tot: string | null; personen: { naam: string } | null };

export type Inschrijving = {
  id: string;
  toernooi_id: string;
  persoon_id: string;
  status: InschrijvingStatus;
  wachtlijst_positie: number | null;
  betaald_op: string | null;
  aanwezig_op: string | null;
  bron: "online" | "organisator" | "ter_plekke" | "import";
  email: string | null;
  telefoon: string | null;
  aangemeld_op: string;
  personen: { naam: string } | null;
  team_naam: string | null;
  inschrijving_leden: Lid[] | null;   // leeg bij enkel
};

export const INSCHRIJVING_VELDEN = "id, toernooi_id, persoon_id, status, wachtlijst_positie, betaald_op, aanwezig_op, bron, email, telefoon, aangemeld_op, personen(naam), team_naam, inschrijving_leden(id, positie, persoon_id, aanwezig_op, actief_tot, personen(naam))";

type MetNaam = { personen: { naam: string } | null; team_naam?: string | null; inschrijving_leden?: Pick<Lid, "positie" | "actief_tot" | "personen">[] | null };

/** De actieve spelers van een koppel, op volgorde (leeg bij enkel). */
export function actieveLeden<L extends Pick<Lid, "positie" | "actief_tot">>(i: { inschrijving_leden?: L[] | null }): L[] {
  return (i.inschrijving_leden ?? []).filter((l) => !l.actief_tot).sort((a, b) => a.positie - b.positie);
}
export const isKoppelInschrijving = (i: { inschrijving_leden?: unknown[] | null }): boolean => (i.inschrijving_leden?.length ?? 0) > 0;

/** Naam van de deelnemer: de speler, of bij een koppel de teamnaam of "Jan & Piet". */
export function naamVan(i: MetNaam): string {
  const leden = actieveLeden(i);
  if (!leden.length) return i.personen?.naam ?? "";
  return koppelNaam(i.team_naam, leden.map((l) => l.personen?.naam ?? "?"));
}

/** Alle namen om op te zoeken (teamnaam en beide spelers). */
export const zoekTekst = (i: MetNaam): string =>
  [naamVan(i), i.personen?.naam, ...actieveLeden(i).map((l) => l.personen?.naam)].filter(Boolean).join(" ").toLowerCase();

/** De status zoals de organisator hem ziet: Aangemeld → Betaald → Aanwezig, plus Wachtlijst en Afgemeld. */
export type Weergave = "aangemeld" | "betaald" | "aanwezig" | "wachtlijst" | "afgemeld";
export function weergave(i: Pick<Inschrijving, "status" | "betaald_op" | "aanwezig_op">): Weergave {
  if (i.status !== "aangemeld") return i.status;
  if (i.aanwezig_op) return "aanwezig";
  if (i.betaald_op) return "betaald";
  return "aangemeld";
}

export const WEERGAVE: Record<Weergave, { label: string; kleur: string }> = {
  aangemeld: { label: "Aangemeld", kleur: "bg-[#13304f] text-[#9ccbff]" },
  betaald: { label: "Betaald", kleur: "bg-[#2a2410] text-[#ffd58a]" },
  aanwezig: { label: "Aanwezig", kleur: "bg-[#0f3a24] text-[#8ff0b9]" },
  wachtlijst: { label: "Wachtlijst", kleur: "bg-[#3a2d10] text-[#ffc36b]" },
  afgemeld: { label: "Afgemeld", kleur: "bg-[#2b2b2b] text-[#bdbdbd]" },
};

export type Tellingen = { aangemeld: number; betaald: number; aanwezig: number; wachtlijst: number; afgemeld: number; nietBetaald: number; nietAanwezig: number };

/** "42 aangemeld, 35 betaald, 31 aanwezig": betaald en aanwezig tellen binnen de aangemelde spelers. */
export function tellingen(lijst: Pick<Inschrijving, "status" | "betaald_op" | "aanwezig_op">[]): Tellingen {
  const a = lijst.filter((i) => i.status === "aangemeld");
  return {
    aangemeld: a.length,
    betaald: a.filter((i) => i.betaald_op).length,
    aanwezig: a.filter((i) => i.aanwezig_op).length,
    wachtlijst: lijst.filter((i) => i.status === "wachtlijst").length,
    afgemeld: lijst.filter((i) => i.status === "afgemeld").length,
    nietBetaald: a.filter((i) => !i.betaald_op).length,
    nietAanwezig: a.filter((i) => !i.aanwezig_op).length,
  };
}

export const FILTERS = {
  alle: "Alle",
  aangemeld: "Aangemeld",
  betaald: "Betaald",
  niet_betaald: "Niet betaald",
  aanwezig: "Aanwezig",
  niet_aanwezig: "Nog niet aanwezig",
  wachtlijst: "Wachtlijst",
  afgemeld: "Afgemeld",
} as const;
export type Filter = keyof typeof FILTERS;

export function filter(lijst: Inschrijving[], f: Filter, zoek: string): Inschrijving[] {
  const z = zoek.trim().toLowerCase();
  return lijst.filter((i) => {
    if (z && !zoekTekst(i).includes(z)) return false;
    switch (f) {
      case "alle": return true;
      case "aangemeld": return i.status === "aangemeld";
      case "betaald": return i.status === "aangemeld" && !!i.betaald_op;
      case "niet_betaald": return i.status === "aangemeld" && !i.betaald_op;
      case "aanwezig": return i.status === "aangemeld" && !!i.aanwezig_op;
      case "niet_aanwezig": return i.status === "aangemeld" && !i.aanwezig_op;
      case "wachtlijst": return i.status === "wachtlijst";
      case "afgemeld": return i.status === "afgemeld";
    }
  });
}

export function sorteer(lijst: Inschrijving[]): Inschrijving[] {
  const orde: Record<InschrijvingStatus, number> = { aangemeld: 0, wachtlijst: 1, afgemeld: 2 };
  return [...lijst].sort(
    (a, b) => orde[a.status] - orde[b.status] || (a.wachtlijst_positie ?? 0) - (b.wachtlijst_positie ?? 0) || naamVan(a).localeCompare(naamVan(b), "nl"),
  );
}

export const METHODES = { contant: "Contant", tikkie: "Tikkie", pin: "Pin", overig: "Overig" } as const;
export type Methode = keyof typeof METHODES;
