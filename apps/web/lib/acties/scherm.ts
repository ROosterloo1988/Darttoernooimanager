"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { metMelding } from "@/lib/veilig";
import { THEMAS, type SchermInstellingen } from "@dart/logica/scherm";

const UUID = /^[0-9a-f-]{36}$/i;

/** Schermindeling opslaan: pagina's, wisseltijd, sponsoren en thema (alleen de organisator; RLS bewaakt dat). */
export async function schermInstellingenOpslaan(id: string, fd: FormData) {
  await vereisProfiel();
  const terug = `/toernooien/${id}/scherm`;
  const geheel = (naam: string, min: number, max: number, wat: string): number => {
    const n = Number(fd.get(naam));
    if (!Number.isInteger(n) || n < min || n > max) redirect(metMelding(terug, "fout", `Kies voor ${wat} een getal van ${min} tot ${max}.`));
    return n;
  };
  const thema = String(fd.get("thema") ?? "donker");
  const accent = String(fd.get("accent") ?? "#ffffff").toLowerCase();
  const stijl = String(fd.get("sponsorbalk_stijl") ?? "wisselen");
  if (!THEMAS.some((t) => t.id === thema)) redirect(metMelding(terug, "fout", "Onbekend thema."));
  if (!/^#[0-9a-f]{6}$/.test(accent)) redirect(metMelding(terug, "fout", "Ongeldige kleur."));
  if (stijl !== "wisselen" && stijl !== "schuiven") redirect(metMelding(terug, "fout", "Onbekende weergave van de sponsorbalk."));
  const scherm: SchermInstellingen = {
    wisseltijd: geheel("wisseltijd", 5, 300, "de wisseltijd (seconden)"),
    nu_en_straks: fd.get("nu_en_straks") === "on",
    sponsorbalk: fd.get("sponsorbalk") === "on",
    sponsorbalk_stijl: stijl,
    sponsorscherm: fd.get("sponsorscherm") === "on",
    sponsorscherm_elke: geheel("sponsorscherm_elke", 1, 10, "het sponsorscherm (elke … wissels)"),
    sponsorscherm_duur: geheel("sponsorscherm_duur", 3, 120, "de duur van het sponsorscherm (seconden)"),
    thema: thema as SchermInstellingen["thema"],
    accent,
    live_borden: fd.get("live_borden") === "on",
    flightboard_logo: fd.get("flightboard_logo") === "on",
  };
  const sponsoren = fd.getAll("sponsor").map(String).filter((x) => UUID.test(x));
  const hoofd = String(fd.get("hoofdsponsor") ?? "");
  if (hoofd && !sponsoren.includes(hoofd)) redirect(metMelding(terug, "fout", "Vink de hoofdsponsor ook aan als sponsor van dit toernooi."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.from("toernooien").update({ scherm }).eq("id", id).select("id");
  if (error || !data?.length) redirect(metMelding(terug, "fout", "Opslaan mislukt" + (error ? ": " + error.message : ": alleen de organisator kan dit wijzigen.")));
  const r = await supabase.rpc("toernooi_sponsoren_zetten", { p_toernooi: id, p_sponsoren: sponsoren, p_hoofdsponsor: hoofd || null });
  if (r.error) redirect(metMelding(terug, "fout", "Sponsoren opslaan mislukt: " + r.error.message));
  revalidatePath(terug);
  redirect(metMelding(terug, "ok", "Schermindeling opgeslagen. Het publieksscherm neemt alles direct over."));
}

/** Nieuwe schermlink maken; de oude link werkt daarna niet meer. */
export async function schermlinkVernieuwen(id: string) {
  await vereisProfiel();
  const terug = `/toernooien/${id}/scherm`;
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("schermcode_vernieuwen", { p_toernooi: id });
  if (error) redirect(metMelding(terug, "fout", error.message));
  revalidatePath(terug);
  redirect(metMelding(terug, "ok", "Nieuwe schermlink gemaakt. Open de nieuwe link op de tv of beamer."));
}

/** Live meekijken aan of uit, of een nieuwe livecode (de oude link werkt dan niet meer). Alleen de organisator. */
export async function liveZetten(id: string, wat: "aan" | "uit" | "nieuw") {
  await vereisProfiel();
  const terug = `/toernooien/${id}/scherm`;
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("live_zetten", { p_toernooi: id, p_aan: wat !== "uit", p_nieuw: wat === "nieuw" });
  if (error) redirect(metMelding(terug, "fout", error.message));
  revalidatePath(terug);
  const melding = wat === "aan" ? "Live meekijken staat aan. Deel de link of de QR-code."
    : wat === "uit" ? "Live meekijken staat uit. Open livepagina's tonen dat meteen."
    : "Nieuwe livelink gemaakt. De oude link werkt niet meer.";
  redirect(metMelding(terug, "ok", melding));
}
