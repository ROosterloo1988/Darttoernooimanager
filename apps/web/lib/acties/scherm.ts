"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { metMelding } from "@/lib/veilig";

/** Instellingen van het publieksscherm opslaan (alleen de organisator; RLS bewaakt dat). */
export async function schermInstellingenOpslaan(id: string, fd: FormData) {
  await vereisProfiel();
  const terug = `/toernooien/${id}/scherm`;
  const wisseltijd = Number(fd.get("wisseltijd"));
  if (!Number.isInteger(wisseltijd) || wisseltijd < 5 || wisseltijd > 300) {
    redirect(metMelding(terug, "fout", "Kies een wisseltijd tussen 5 en 300 seconden."));
  }
  const scherm = { wisseltijd, nu_en_straks: fd.get("nu_en_straks") === "on" };
  const supabase = await maakServerClient();
  const { data, error } = await supabase.from("toernooien").update({ scherm }).eq("id", id).select("id");
  if (error || !data?.length) redirect(metMelding(terug, "fout", "Opslaan mislukt" + (error ? ": " + error.message : ": alleen de organisator kan dit wijzigen.")));
  revalidatePath(terug);
  redirect(metMelding(terug, "ok", "Scherminstellingen opgeslagen. Het publieksscherm neemt ze direct over."));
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
