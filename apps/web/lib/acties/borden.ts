"use server";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { qrSvg } from "@/lib/qr";
import { siteUrl } from "@/lib/veilig";

/* Borden en tablets beheren (organisator en medewerkers; de database controleert de rechten). */

type Uitkomst = { fout?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const foutTekst = (m: string) => (m.includes("Geen toegang") ? "Je hebt geen rechten voor deze actie." : m);
const ververs = (t: string) => revalidatePath(`/toernooien/${t}/borden`);

export type Koppelcode = { code: string; verloopt_op: string; url: string; qr: string };

/** Nieuwe koppelcode voor een bord, met de QR-code (link naar /bord?code=…). */
export async function koppelcodeMaken(toernooi: string, bord: number): Promise<Koppelcode | Uitkomst> {
  await vereisProfiel();
  if (!UUID.test(toernooi)) return { fout: "Onbekend toernooi." };
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("koppelcode_maken", { p_toernooi: toernooi, p_bord: bord });
  if (error) return { fout: foutTekst(error.message) };
  const d = data as { code: string; verloopt_op: string };
  const url = `${siteUrl()}/bord?code=${d.code}`;
  return { ...d, url, qr: await qrSvg(url) };
}

export async function apparaatOntkoppelen(toernooi: string, apparaat: string): Promise<Uitkomst> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("apparaat_ontkoppelen", { p_apparaat: apparaat });
  ververs(toernooi);
  return error ? { fout: foutTekst(error.message) } : {};
}

export async function apparaatVerhangen(toernooi: string, apparaat: string, bord: number): Promise<Uitkomst> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("apparaat_verhangen", { p_apparaat: apparaat, p_bord: bord });
  ververs(toernooi);
  return error ? { fout: foutTekst(error.message) } : {};
}

export async function apparaatHernoemen(toernooi: string, apparaat: string, naam: string): Promise<Uitkomst> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("apparaat_hernoemen", { p_apparaat: apparaat, p_naam: naam });
  ververs(toernooi);
  return error ? { fout: foutTekst(error.message) } : {};
}

export async function bordModusZetten(toernooi: string, bord: number, modus: "tablet" | "handmatig"): Promise<Uitkomst> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("bord_modus_zetten", { p_toernooi: toernooi, p_bord: bord, p_modus: modus });
  ververs(toernooi);
  return error ? { fout: foutTekst(error.message) } : {};
}
