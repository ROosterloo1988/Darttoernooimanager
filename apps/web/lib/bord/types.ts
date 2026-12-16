/* Gedeelde types van de tablet-API (/api/bord). Geen serverimports: ook de tablet gebruikt dit. */
import type { BordWeergave, X01Format } from "@dart/logica/bord";
import type { Beurt, LegStart } from "@dart/logica/x01";

export type BordWedstrijdRij = {
  id: string;
  toernooi_id: string;
  sleutel: string;
  bord: number | null;
  deelnemer_a: string;
  deelnemer_b: string;
  format: X01Format;
  teller_deelnemer: string | null;
  teller_persoon: string | null;
  status: "klaar" | "bezig" | "uitgespeeld" | "bevestigd" | "geannuleerd";
  versie: number;
  begint: string | null;
  winnaar: string | null;
  legs_a: number; legs_b: number; sets_a: number; sets_b: number;
  /** koppels: per leg wie van elk koppel begint */
  legs: LegStart[];
  /** alle beurten, ook ongedaan gemaakte (ids van de tablet) */
  beurten: Beurt[];
};

/** Wat de tablet stuurt na elke beurt: de hele lijst (opnieuw sturen is veilig). */
export type BeurtenVerzoek = { wedstrijd: string; versie: number; begint: string | null; legStarts: LegStart[]; beurten: Beurt[] };
export type BeurtenAntwoord =
  | { ok: true; wedstrijd: BordWedstrijdRij }
  | { ok: false; reden: "versie" | "bevestigd" | "vervallen"; wedstrijd: BordWedstrijdRij };

export type BordAntwoord = {
  apparaat: { id: string; naam: string; bord: number | null };
  kanaal: string;
  toernooi: { naam: string; type: "enkel" | "koppels"; status: string };
  bordModus: "tablet" | "handmatig" | null;
  weergave: BordWeergave;
  /** De klaargezette wedstrijd (alleen als het bord op tablet staat en er een wedstrijd is). */
  wedstrijd: BordWedstrijdRij | null;
  /** Namen van spelers van koppels (persoon-id → naam), voor de tellerkeuze. */
  personen: Record<string, string>;
  serverTijd: string;
};

export type BordFout = { fout: string; ontkoppeld?: boolean };
