import { lokaalNaarISO, vandaag } from "@/lib/tijd";
import type { SchermInstellingen } from "@dart/logica/scherm";
import type { FaseFormat, Formats, FormatFase } from "@dart/logica/bord";
export type { SchermInstellingen, FaseFormat, Formats, FormatFase };

export type Speelformat = {
  startscore: number; poule_best_of: number; ko_best_of: number; finale_best_of: number;
  /** v2, optioneel: best of per knock-outronde (sleutels als settings.bestOfRonden: "1" = halve finale, …, "derde"). */
  ronden?: Record<string, number>;
};
export type Doorgang = {
  winnaars: number; verliezers: number; derde_plaats_wr: boolean; derde_plaats_vr: boolean;
  per_grootte?: Record<string, number>;   // v2, optioneel: naar de winnaarsronde per poulegrootte, bijv. {"5":3}
  aanvullen?: boolean;                    // v2, optioneel: winnaarsronde aanvullen tot 4/8/16/32 met de beste volgende nummers
};
/** Poulegroottes waarvoor je in het formulier een eigen doorgang kunt kiezen. */
export const DOORGANG_GROOTTEN = [3, 4, 5, 6, 7, 8] as const;
export type ToernooiStatus = "concept" | "inschrijving" | "bezig" | "afgerond";
export type ToernooiType = "enkel" | "koppels";
export type ToernooiModus = "handmatig" | "tablet";
export type InschrijfgeldPer = "deelnemer" | "persoon";

export const TYPE_LABEL: Record<ToernooiType, string> = { enkel: "Enkel (1 tegen 1)", koppels: "Koppels (2 tegen 2)" };
export const MODUS_LABEL: Record<ToernooiModus, string> = { handmatig: "Handmatig", tablet: "Tablet per bord" };

/** v2 fase 10: aantallen deelnemers voor een oefentoernooi. */
export const OEFEN_AANTALLEN = [8, 12, 16, 24, 32] as const;

export type Toernooi = {
  id: string;
  eigenaar_id: string;
  naam: string;
  datum: string;
  starttijd: string | null;
  locatie: string;
  borden: number;
  max_deelnemers: number | null;
  inschrijfgeld_centen: number;
  inschrijving_sluit_op: string | null;
  opgeven_naam: string | null;       // opgeven via de telefoon (op de poster), optioneel
  opgeven_telefoon: string | null;   // 06 + 8 cijfers
  poster_opmerking: string | null;   // bijv. voorwaarden, op de poster (max. 200 tekens)
  type: ToernooiType;                // v2: enkel of koppels (vast zodra er inschrijvingen zijn)
  modus: ToernooiModus;              // v2: handmatig (zoals 0.99) of tablet per bord
  inschrijfgeld_per: InschrijfgeldPer; // bij koppels: per koppel (deelnemer) of per persoon
  speelformat: Speelformat;
  formats: Formats;                  // v2: per fase start/in/uit/sets voor scoren op de tablet ({} = standaard)
  doorgang: Doorgang;
  status: ToernooiStatus;
  publieke_slug: string;
  schermcode: string;
  korte_naam: string;   // inschrijflink: <site>/<korte_naam>
  schermkort: string;   // schermlink: <site>/s/<schermkort>
  scherm: SchermInstellingen;
  live_openbaar?: boolean;   // v2 fase 8: livepagina /live/<livecode> zonder login
  livecode?: string | null;
  oefen?: boolean;           // v2 fase 10: oefentoernooi (verzonnen spelers, niet in de historie)
  gekopieerd_van: string | null;
  aangemaakt_op: string;
  bijgewerkt_op: string;
};

export const STATUS_LABEL: Record<ToernooiStatus, string> = {
  concept: "Concept",
  inschrijving: "Inschrijving open",
  bezig: "Bezig",
  afgerond: "Afgerond",
};

export const STANDAARD_FORMAT: Speelformat = { startscore: 501, poule_best_of: 3, ko_best_of: 3, finale_best_of: 5 };
export const STANDAARD_DOORGANG: Doorgang = { winnaars: 2, verliezers: 2, derde_plaats_wr: false, derde_plaats_vr: false };

export type Categorie = "lopend" | "komend" | "afgelopen";

/** Indeling voor het dashboard: bezig = lopend; afgerond of datum voorbij = afgelopen; anders komend. */
export function categorie(t: Pick<Toernooi, "status" | "datum">, nu = vandaag()): Categorie {
  if (t.status === "bezig") return "lopend";
  if (t.status === "afgerond" || t.datum < nu) return "afgelopen";
  return "komend";
}

/** 06-nummer uit vrije invoer (spaties, streepjes, +31 of 0031 mogen): "0612345678", of null als het geen 06-nummer is. */
export function mobielNummer(ruw: string): string | null {
  let n = ruw.replace(/[\s\-().]/g, "");
  if (n.startsWith("+316")) n = "0" + n.slice(3);
  else if (n.startsWith("00316")) n = "0" + n.slice(4);
  return /^06\d{8}$/.test(n) ? n : null;
}
/** 0612345678 → "06-12345678". */
export const mobielTekst = (n: string) => `${n.slice(0, 2)}-${n.slice(2)}`;

export function euro(centen: number): string {
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(centen / 100);
}

/** Bedrag dat een deelnemer betaalt: bij koppels met inschrijfgeld per persoon het dubbele. */
type Geld = { inschrijfgeld_centen: number; type?: string | null; inschrijfgeld_per?: string | null };
export const bedragPerDeelnemer = (t: Geld): number =>
  t.inschrijfgeld_centen * (t.type === "koppels" && t.inschrijfgeld_per === "persoon" ? 2 : 1);

/** "€ 5,00", "€ 5,00 per koppel" of "€ 2,50 per persoon (€ 5,00 per koppel)" (kort: zonder het deel tussen haakjes). */
export function inschrijfgeldTekst(t: Geld, kort = false): string {
  if (t.type !== "koppels") return euro(t.inschrijfgeld_centen);
  return t.inschrijfgeld_per === "persoon"
    ? `${euro(t.inschrijfgeld_centen)} per persoon` + (kort ? "" : ` (${euro(bedragPerDeelnemer(t))} per koppel)`)
    : `${euro(t.inschrijfgeld_centen)} per koppel`;
}

export function formatTekst(f: Speelformat): string {
  const ronden = Object.entries(f.ronden ?? {}).filter(([k]) => KO_RONDEN.some((r) => r.sleutel === k))
    .sort(([a], [b]) => (a === "derde" ? 99 : +a) - (b === "derde" ? 99 : +b))
    .map(([k, n]) => `${KO_RONDEN.find((r) => r.sleutel === k)!.label.toLowerCase()} best of ${n}`);
  return `${f.startscore}, best of ${f.poule_best_of} legs (poule), best of ${f.ko_best_of} (knock-out)` + (ronden.length ? `, ${ronden.join(", ")}` : "") + `, finale best of ${f.finale_best_of}`;
}

export function doorgangTekst(d: Doorgang): string {
  const w = d.winnaars === 1 ? "Plaats 1" : `Plaats 1 t/m ${d.winnaars}`;
  let v: string;
  if (d.verliezers === 0) v = "geen verliezersronde";
  else if (d.verliezers === -1) v = `plaats ${d.winnaars + 1} en lager → Verliezersronde`;
  else v = (d.verliezers === 1 ? `plaats ${d.winnaars + 1}` : `plaats ${d.winnaars + 1} t/m ${d.winnaars + d.verliezers}`) + " → Verliezersronde";
  const per = Object.entries(d.per_grootte ?? {}).sort(([a], [b]) => +a - +b).map(([g, n]) => `poule van ${g}: plaats 1 t/m ${n}`);
  return `${w} → Winnaarsronde, ${v}` + (per.length ? ` (${per.join(", ")})` : "") + (d.aanvullen ? ", winnaarsronde aangevuld met de beste volgende nummers" : "");
}

/** v2: per poulegrootte (velden door_3 … door_8, leeg = standaard) en aanvullen. Alleen opgenomen als ingevuld. */
function leesDoorgangExtra(fd: FormData): Pick<Doorgang, "per_grootte" | "aanvullen"> {
  const per: Record<string, number> = {};
  for (const g of DOORGANG_GROOTTEN) {
    const v = String(fd.get("door_" + g) ?? "").trim();
    const n = Number(v);
    if (v && Number.isInteger(n) && n >= 1 && n < g) per[String(g)] = n;
  }
  return { ...(Object.keys(per).length ? { per_grootte: per } : {}), ...(fd.get("aanvullen") === "on" ? { aanvullen: true } : {}) };
}

function geheel(v: FormDataEntryValue | null, min: number, max: number, standaard: number): number {
  const n = Number(String(v ?? "").trim());
  return Number.isInteger(n) && n >= min && n <= max ? n : standaard;
}

export type ToernooiInvoer = Omit<Toernooi, "id" | "eigenaar_id" | "publieke_slug" | "schermcode" | "korte_naam" | "schermkort" | "scherm" | "gekopieerd_van" | "aangemaakt_op" | "bijgewerkt_op">
  & { korte_naam?: string };

// zelfde lijst als public._gereserveerde_naam in de database: deze namen zijn al een pagina van de site
const GERESERVEERD = new Set(["dashboard", "historie", "spelers", "sponsoren", "account", "beheer", "toernooien", "inloggen", "registreren",
  "wachtwoord-vergeten", "wachtwoord-herstellen", "inschrijven", "afmelden", "scherm", "s", "uitnodiging", "auth", "geblokkeerd", "offline",
  "api", "rest", "realtime", "storage", "graphql", "functions", "admin", "beheerder", "studio", "manifest", "sw", "favicon", "robots",
  "sitemap", "nieuw", "toernooi", "bord", "live"]);

/** Controleert een korte naam voor de inschrijflink. Geeft een foutmelding of de (opgeschoonde) naam. */
export function controleerKorteNaam(ruw: string): { fout: string } | { naam: string } {
  const naam = ruw.trim().toLowerCase().replace(/\s+/g, "-");
  if (!/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/.test(naam)) {
    return { fout: "De korte link mag alleen kleine letters, cijfers en streepjes bevatten (maximaal 40 tekens, niet beginnen of eindigen met een streepje)." };
  }
  if (GERESERVEERD.has(naam)) return { fout: `"${naam}" is al een pagina van de site; kies een andere korte link.` };
  return { naam };
}

/** Leest en controleert het toernooiformulier. Geeft een foutmelding of de gegevens. */
export function leesToernooiFormulier(fd: FormData): { fout: string } | { gegevens: ToernooiInvoer } {
  const naam = String(fd.get("naam") ?? "").trim();
  if (!naam) return { fout: "Vul een naam in." };
  if (naam.length > 120) return { fout: "De naam is te lang (maximaal 120 tekens)." };
  const datum = String(fd.get("datum") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return { fout: "Kies een datum." };
  const starttijd = String(fd.get("starttijd") ?? "");
  const maxRuw = String(fd.get("max_deelnemers") ?? "").trim();
  const max = maxRuw === "" ? null : Number(maxRuw);
  if (max !== null && (!Number.isInteger(max) || max < 2 || max > 1024)) return { fout: "Maximaal aantal deelnemers moet tussen 2 en 1024 liggen (of leeg voor geen maximum)." };
  const geldRuw = String(fd.get("inschrijfgeld") ?? "0").trim().replace(",", ".");
  const geld = geldRuw === "" ? 0 : Number(geldRuw);
  if (!Number.isFinite(geld) || geld < 0 || geld > 10000) return { fout: "Ongeldig inschrijfgeld." };
  const sluitRuw = String(fd.get("inschrijving_sluit_op") ?? "");
  const sluit = sluitRuw ? lokaalNaarISO(sluitRuw) : null;
  if (sluitRuw && !sluit) return { fout: "Ongeldige sluitingsdatum voor de voorinschrijving." };
  const status = String(fd.get("status") ?? "concept") as ToernooiStatus;
  const opgevenNaam = String(fd.get("opgeven_naam") ?? "").trim().slice(0, 60);
  const telRuw = String(fd.get("opgeven_telefoon") ?? "").trim();
  const opgevenTel = telRuw ? mobielNummer(telRuw) : null;
  if (telRuw && !opgevenTel) return { fout: "Vul bij opgeven via de telefoon een geldig 06-nummer in (bijv. 06-12345678)." };
  if (opgevenTel && !opgevenNaam) return { fout: "Vul bij opgeven via de telefoon ook een naam in." };
  // opmerking: hooguit 3 regels, lege regels en dubbele spaties eruit
  const opmerking = String(fd.get("poster_opmerking") ?? "").split(/\r?\n/).map((r) => r.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  if (opmerking.length > 200) return { fout: `De opmerking op de poster is te lang (${opmerking.length} van maximaal 200 tekens).` };
  if (opmerking.split("\n").length > 3) return { fout: "De opmerking op de poster mag hooguit 3 regels hebben." };
  const korteRuw = String(fd.get("korte_naam") ?? "").trim();
  const korte = korteRuw ? controleerKorteNaam(korteRuw) : null;
  if (korte && "fout" in korte) return { fout: korte.fout };
  const verliezers = geheel(fd.get("verliezers"), -1, 8, 2);
  return {
    gegevens: {
      naam,
      datum,
      starttijd: /^\d{2}:\d{2}/.test(starttijd) ? starttijd.slice(0, 5) : null,
      locatie: String(fd.get("locatie") ?? "").trim().slice(0, 200),
      borden: geheel(fd.get("borden"), 1, 64, 4),
      max_deelnemers: max,
      inschrijfgeld_centen: Math.round(geld * 100),
      inschrijving_sluit_op: sluit,
      opgeven_naam: opgevenTel ? opgevenNaam : null,
      opgeven_telefoon: opgevenTel,
      poster_opmerking: opmerking || null,
      type: fd.get("type") === "koppels" ? "koppels" : "enkel",
      modus: fd.get("modus") === "tablet" ? "tablet" : "handmatig",
      inschrijfgeld_per: fd.get("type") === "koppels" && fd.get("inschrijfgeld_per") === "persoon" ? "persoon" : "deelnemer",
      speelformat: {
        startscore: geheel(fd.get("startscore"), 101, 1001, 501),
        poule_best_of: geheel(fd.get("poule_best_of"), 1, 21, 3),
        ko_best_of: geheel(fd.get("ko_best_of"), 1, 21, 3),
        finale_best_of: geheel(fd.get("finale_best_of"), 1, 21, 5),
        ...leesRonden(fd),
      },
      formats: leesFormats(fd),
      doorgang: {
        winnaars: geheel(fd.get("winnaars"), 1, 8, 2),
        verliezers,
        derde_plaats_wr: fd.get("derde_plaats_wr") === "on",
        derde_plaats_vr: fd.get("derde_plaats_vr") === "on" && verliezers !== 0,
        ...leesDoorgangExtra(fd),
      },
      status: (Object.keys(STATUS_LABEL) as ToernooiStatus[]).includes(status) ? status : "concept",
      ...(korte ? { korte_naam: korte.naam } : {}),
    },
  };
}

/** Knock-outrondes met een eigen best of (de finale heeft er al een). Sleutel = rondes vóór de finale. */
export const KO_RONDEN: { sleutel: string; label: string }[] = [
  { sleutel: "1", label: "Halve finale" }, { sleutel: "2", label: "Kwartfinale" }, { sleutel: "3", label: "Achtste finale" },
  { sleutel: "4", label: "Zestiende finale" }, { sleutel: "derde", label: "3e/4e plaats" },
];

function leesRonden(fd: FormData): { ronden?: Record<string, number> } {
  const ronden: Record<string, number> = {};
  for (const { sleutel } of KO_RONDEN) {
    const n = Number(fd.get(`bo_ronde_${sleutel}`));
    if (Number.isInteger(n) && n >= 1 && n <= 21 && n % 2 === 1) ronden[sleutel] = n;
  }
  return Object.keys(ronden).length ? { ronden } : {};
}

export const FASEN: { fase: FormatFase; label: string }[] = [
  { fase: "poule", label: "Poule" }, { fase: "ko", label: "Knock-out" }, { fase: "finale", label: "Finale" },
];
export const STARTSCORES = [301, 501, 701] as const;

/** Formats per fase uit het formulier. Alleen afwijkingen van de standaard worden bewaard. */
function leesFormats(fd: FormData): Formats {
  const uit: Formats = {};
  for (const { fase } of FASEN) {
    const f: FaseFormat = {};
    const start = Number(fd.get(`f_${fase}_start`));
    if ((STARTSCORES as readonly number[]).includes(start)) f.start = start;
    if (fd.get(`f_${fase}_in`) === "double") f.in = "double";
    const u = fd.get(`f_${fase}_uit`);
    if (u === "master" || u === "single") f.uit = u;
    const sets = Number(fd.get(`f_${fase}_sets`));
    if (Number.isInteger(sets) && sets > 1 && sets <= 13 && sets % 2 === 1) f.sets = sets;
    if (Object.keys(f).length) uit[fase] = f;
  }
  return uit;
}
