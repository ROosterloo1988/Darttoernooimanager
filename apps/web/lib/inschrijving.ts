export type InschrijvingStatus = "aangemeld" | "wachtlijst" | "afgemeld";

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
};

export const INSCHRIJVING_VELDEN = "id, toernooi_id, persoon_id, status, wachtlijst_positie, betaald_op, aanwezig_op, bron, email, telefoon, aangemeld_op, personen(naam)";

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
    if (z && !(i.personen?.naam ?? "").toLowerCase().includes(z)) return false;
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
    (a, b) => orde[a.status] - orde[b.status] || (a.wachtlijst_positie ?? 0) - (b.wachtlijst_positie ?? 0) || (a.personen?.naam ?? "").localeCompare(b.personen?.naam ?? "", "nl"),
  );
}

export const METHODES = { contant: "Contant", tikkie: "Tikkie", pin: "Pin", overig: "Overig" } as const;
export type Methode = keyof typeof METHODES;
