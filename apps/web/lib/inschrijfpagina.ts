import "server-only";
import { cache } from "react";
import { maakServerClient } from "@/lib/supabase/server";

export type InschrijfInfo = {
  toernooi_id: string; naam: string; datum: string; starttijd: string | null; locatie: string; inschrijfgeld_centen: number;
  inschrijving_sluit_op: string | null; status: string; open: boolean; max_deelnemers: number | null; aangemeld: number; vol: boolean;
  organisatie: string; logo_pad: string | null; type: "enkel" | "koppels"; inschrijfgeld_per: "deelnemer" | "persoon";
};

export const haalInschrijfInfo = cache(async (slug: string): Promise<InschrijfInfo | null> => {
  const supabase = await maakServerClient();
  const { data } = await supabase.rpc("inschrijfpagina", { p_slug: slug });
  return (data as InschrijfInfo[] | null)?.[0] ?? null;
});
