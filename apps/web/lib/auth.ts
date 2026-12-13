import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { maakServerClient } from "@/lib/supabase/server";

export type Profiel = {
  id: string;
  email: string;
  naam: string;
  organisatie_naam: string;
  logo_pad: string | null;
  rol: "beheerder" | "organisator";
  geblokkeerd_op: string | null;
  aangemaakt_op: string;
};

/** Ingelogde gebruiker met profiel, of null. Eén keer per request opgehaald. */
export const huidigeGebruiker = cache(async () => {
  const supabase = await maakServerClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;
  const { data: profiel } = await supabase.from("profielen").select("*").eq("id", id).single<Profiel>();
  if (!profiel) return null;
  return profiel;
});

/** Voor beveiligde pagina's en acties: stuurt naar inloggen of de geblokkeerd-pagina. */
export async function vereisProfiel(): Promise<Profiel> {
  const p = await huidigeGebruiker();
  if (!p) redirect("/inloggen");
  if (p.geblokkeerd_op) redirect("/geblokkeerd");
  return p;
}

export async function vereisBeheerder(): Promise<Profiel> {
  const p = await vereisProfiel();
  if (p.rol !== "beheerder") redirect("/dashboard");
  return p;
}
