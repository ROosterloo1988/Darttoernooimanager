/* Gedeelde types van de tablet-API (/api/bord). Geen serverimports: ook de tablet gebruikt dit. */
import type { BordWeergave, X01Format } from "@dart/logica/bord";

export type BordWedstrijdRij = {
  id: string;
  sleutel: string;
  bord: number | null;
  deelnemer_a: string;
  deelnemer_b: string;
  format: X01Format;
  teller_deelnemer: string | null;
  teller_persoon: string | null;
  status: "klaar" | "bezig" | "uitgespeeld" | "bevestigd" | "geannuleerd";
  versie: number;
};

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
