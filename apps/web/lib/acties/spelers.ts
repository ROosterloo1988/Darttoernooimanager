"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { metMelding } from "@/lib/veilig";

export async function spelerHernoemen(id: string, fd: FormData) {
  await vereisProfiel();
  const naam = String(fd.get("naam") ?? "").trim().replace(/\s+/g, " ");
  if (!naam || naam.length > 80) redirect(metMelding(`/spelers/${id}`, "fout", "Vul een naam in (maximaal 80 tekens)."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.from("personen").update({ naam }).eq("id", id).is("verwijderd_op", null).select("id");
  if (error?.code === "23505") redirect(metMelding(`/spelers/${id}`, "fout", "Er bestaat al een speler met deze naam."));
  if (error || !data?.length) redirect(metMelding(`/spelers/${id}`, "fout", "Wijzigen mislukt."));
  revalidatePath("/spelers");
  redirect(metMelding(`/spelers/${id}`, "ok", "Naam gewijzigd."));
}

export async function spelerVerwijderen(id: string) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("persoon_verwijderen", { p_persoon: id });
  if (error) redirect(metMelding(`/spelers/${id}`, "fout", "Verwijderen mislukt: " + error.message));
  revalidatePath("/spelers");
  redirect(metMelding("/spelers", "ok", "De gegevens van de speler zijn verwijderd. De uitslagen blijven anoniem bewaard."));
}
