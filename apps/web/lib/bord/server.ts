import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { bordWeergave, type X01Format } from "@dart/logica/bord";
import type { Stand } from "@dart/logica";
import { maakAdminClient } from "@/lib/supabase/admin";
import type { BordAntwoord, BordFout, BordWedstrijdRij } from "./types";

/*
 * Server van de bordtablet. Een tablet heeft geen account maar een apparaattoken (Authorization: Bearer).
 * Alleen de sha256 gaat naar de database; de functies bord_api_* (alleen voor de service-rol) bepalen
 * daaruit apparaat, toernooi en bord. Zo kan een tablet nooit iets op een ander bord doen.
 */

export const nieuwToken = (): string => randomBytes(32).toString("base64url");
export const tokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

export function fout(status: number, tekst: string, extra: Partial<BordFout> = {}) {
  return NextResponse.json({ fout: tekst, ...extra } satisfies BordFout, { status, headers: { "Cache-Control": "no-store" } });
}

export function adminOfFout() {
  const sb = maakAdminClient();
  return sb ?? null;
}
export const GEEN_SLEUTEL = "De server is niet goed ingesteld (SUPABASE_SERVICE_ROLE_KEY ontbreekt).";

/** Token uit de header; null als er geen (geldig ogend) token is. */
export function tokenUit(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(h.trim());
  return m ? m[1] : null;
}

/** Eenvoudige rem op het raden van koppelcodes: per adres hoogstens 20 pogingen per 10 minuten. */
const pogingen = new Map<string, { n: number; tot: number }>();
export function teVaak(sleutel: string, max = 20, ms = 10 * 60_000): boolean {
  const nu = Date.now();
  if (pogingen.size > 5000) for (const [k, v] of pogingen) if (v.tot < nu) pogingen.delete(k);
  const p = pogingen.get(sleutel);
  if (!p || p.tot < nu) { pogingen.set(sleutel, { n: 1, tot: nu + ms }); return false; }
  p.n++;
  return p.n > max;
}

type Ruw = {
  apparaat: { id: string; naam: string; bord: number | null; kanaal: string };
  toernooi: { id: string; naam: string; status: string; type: "enkel" | "koppels"; modus: string; speelformat: { startscore?: number } | null };
  bord_modus: "tablet" | "handmatig" | null;
  stand: Stand | null;
  personen: Record<string, string> | null;
  wedstrijd: BordWedstrijdRij | null;
};

/**
 * Bord van deze tablet ophalen en de wedstrijd die de stand op het bord zet klaarzetten.
 * null = token onbekend of ontkoppeld.
 */
export async function bordVoorTablet(token: string, status: unknown): Promise<BordAntwoord | null> {
  const sb = maakAdminClient();
  if (!sb) throw new Error(GEEN_SLEUTEL);
  const hash = tokenHash(token);
  const st = status && typeof status === "object" ? status : null;
  const { data, error } = await sb.rpc("bord_api_ophalen", { p_token_hash: hash, p_status: st });
  if (error) throw new Error(error.message);
  if (!data) return null;
  const r = data as Ruw;
  const startscore = Number(r.toernooi.speelformat?.startscore) || 501;
  const afgerond = r.toernooi.status === "afgerond";
  const stand = r.toernooi.status === "bezig" || afgerond ? r.stand : null;
  const weergave = afgerond ? ({ soort: "klaar" } as const) : bordWeergave(stand, r.apparaat.bord, startscore);

  let wedstrijd: BordWedstrijdRij | null = null;
  if (r.apparaat.bord != null && r.bord_modus === "tablet" && !afgerond) {
    const w = weergave.soort === "wedstrijd" ? weergave.wedstrijd : null;
    const { data: rij, error: e2 } = await sb.rpc("bord_api_klaarzetten", {
      p_token_hash: hash,
      p_sleutel: w?.sleutel ?? null,
      p_a: w?.a.id ?? null,
      p_b: w?.b.id ?? null,
      p_format: (w?.format ?? null) as X01Format | null,
      p_teller: w?.teller?.id ?? null,
    });
    if (e2) throw new Error(e2.message);
    wedstrijd = (rij as BordWedstrijdRij | null) ?? null;
  }
  return {
    apparaat: { id: r.apparaat.id, naam: r.apparaat.naam, bord: r.apparaat.bord },
    kanaal: r.apparaat.kanaal,
    toernooi: { naam: r.toernooi.naam, type: r.toernooi.type, status: r.toernooi.status },
    bordModus: r.bord_modus,
    weergave,
    wedstrijd,
    personen: r.personen ?? {},
    serverTijd: new Date().toISOString(),
  };
}
