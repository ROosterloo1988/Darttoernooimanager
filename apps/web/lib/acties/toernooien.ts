"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { leesToernooiFormulier, type ToernooiStatus } from "@/lib/toernooi";
import { metMelding } from "@/lib/veilig";

const UUID = /^[0-9a-f-]{36}$/i;

export async function toernooiAanmaken(fd: FormData) {
  const p = await vereisProfiel();
  const kopie = String(fd.get("gekopieerd_van") ?? "");
  const terug = kopie && UUID.test(kopie) ? `/toernooien/nieuw?kopie=${kopie}` : "/toernooien/nieuw";
  const r = leesToernooiFormulier(fd);
  if ("fout" in r) redirect(metMelding(terug, "fout", r.fout));
  const supabase = await maakServerClient();
  const { data, error } = await supabase
    .from("toernooien")
    .insert({ ...r.gegevens, eigenaar_id: p.id, gekopieerd_van: kopie && UUID.test(kopie) ? kopie : null })
    .select("id")
    .single();
  if (error || !data) redirect(metMelding(terug, "fout", "Opslaan mislukt: " + (error?.message ?? "onbekende fout")));
  revalidatePath("/dashboard");
  redirect(metMelding(`/toernooien/${data.id}`, "ok", "Toernooi aangemaakt."));
}

export async function toernooiBijwerken(id: string, fd: FormData) {
  await vereisProfiel();
  const r = leesToernooiFormulier(fd);
  if ("fout" in r) redirect(metMelding(`/toernooien/${id}/bewerken`, "fout", r.fout));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.from("toernooien").update(r.gegevens).eq("id", id).select("id");
  if (error || !data?.length) redirect(metMelding(`/toernooien/${id}/bewerken`, "fout", "Opslaan mislukt" + (error ? ": " + error.message : ": geen rechten om dit toernooi te wijzigen.")));
  revalidatePath("/dashboard");
  redirect(metMelding(`/toernooien/${id}`, "ok", "Wijzigingen opgeslagen."));
}

export async function toernooiStatusZetten(id: string, status: ToernooiStatus) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data } = await supabase.from("toernooien").update({ status }).eq("id", id).select("id");
  revalidatePath("/dashboard");
  redirect(metMelding(`/toernooien/${id}`, data?.length ? "ok" : "fout", data?.length ? "Status bijgewerkt." : "Alleen de organisator kan de status wijzigen."));
}

export async function toernooiVerwijderen(id: string) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data } = await supabase.from("toernooien").delete().eq("id", id).select("id");
  if (!data?.length) redirect(metMelding(`/toernooien/${id}`, "fout", "Verwijderen mislukt: alleen de organisator kan een toernooi verwijderen."));
  revalidatePath("/dashboard");
  redirect(metMelding("/dashboard", "ok", "Toernooi verwijderd."));
}

export async function medewerkerUitnodigen(id: string, fd: FormData) {
  const p = await vereisProfiel();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const terug = `/toernooien/${id}`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(metMelding(terug, "fout", "Vul een geldig e-mailadres in."));
  if (email === p.email.toLowerCase()) redirect(metMelding(terug, "fout", "Je kunt jezelf niet uitnodigen."));
  const supabase = await maakServerClient();
  const { error } = await supabase.from("uitnodigingen").insert({ toernooi_id: id, email, aangemaakt_door: p.id });
  if (error) redirect(metMelding(terug, "fout", "Uitnodigen mislukt: alleen de organisator kan medewerkers uitnodigen."));
  revalidatePath(terug);
  redirect(metMelding(terug, "ok", `Uitnodiging voor ${email} aangemaakt. Kopieer de link en stuur hem door.`));
}

export async function uitnodigingIntrekken(id: string, uitnodigingId: string) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  await supabase.from("uitnodigingen").delete().eq("id", uitnodigingId).eq("toernooi_id", id);
  revalidatePath(`/toernooien/${id}`);
  redirect(metMelding(`/toernooien/${id}`, "ok", "Uitnodiging ingetrokken."));
}

export async function medewerkerVerwijderen(id: string, profielId: string) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  await supabase.from("toernooi_medewerkers").delete().eq("toernooi_id", id).eq("profiel_id", profielId);
  revalidatePath(`/toernooien/${id}`);
  redirect(metMelding(`/toernooien/${id}`, "ok", "Medewerker verwijderd."));
}

export async function uitnodigingAccepteren(token: string) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("accepteer_uitnodiging", { p_token: token });
  if (error) redirect(metMelding(`/uitnodiging/${token}`, "fout", error.message));
  revalidatePath("/dashboard");
  redirect(metMelding(`/toernooien/${data}`, "ok", "Je bent nu medewerker bij dit toernooi."));
}
