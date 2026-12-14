"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { maakAdminClient } from "@/lib/supabase/admin";
import { vereisBeheerder, vereisProfiel } from "@/lib/auth";
import { metMelding } from "@/lib/veilig";
import { controleerLogo, uploadLogo, verwijderLogo } from "@/lib/upload";

export async function profielOpslaan(fd: FormData) {
  const p = await vereisProfiel();
  const naam = String(fd.get("naam") ?? "").trim().slice(0, 80);
  const organisatie_naam = String(fd.get("organisatie_naam") ?? "").trim().slice(0, 120);
  if (!naam) redirect(metMelding("/account", "fout", "Vul je naam in."));
  const supabase = await maakServerClient();
  const { error } = await supabase.from("profielen").update({ naam, organisatie_naam }).eq("id", p.id);
  if (error) redirect(metMelding("/account", "fout", "Opslaan mislukt."));
  revalidatePath("/", "layout");
  redirect(metMelding("/account", "ok", "Gegevens opgeslagen."));
}

/** Organisatielogo (inschrijfpagina, poster en publieksscherm). */
export async function organisatieLogoOpslaan(fd: FormData) {
  const p = await vereisProfiel();
  const logo = await controleerLogo(fd.get("logo"));
  if ("fout" in logo) redirect(metMelding("/account", "fout", logo.fout));
  const supabase = await maakServerClient();
  const up = await uploadLogo(supabase, p.id, "organisatie", logo);
  if ("fout" in up) redirect(metMelding("/account", "fout", up.fout));
  const { error } = await supabase.from("profielen").update({ logo_pad: up.pad }).eq("id", p.id);
  if (error) {
    await verwijderLogo(supabase, up.pad);
    redirect(metMelding("/account", "fout", "Opslaan mislukt."));
  }
  await verwijderLogo(supabase, p.logo_pad);
  revalidatePath("/", "layout");
  redirect(metMelding("/account", "ok", "Organisatielogo opgeslagen."));
}

export async function organisatieLogoVerwijderen() {
  const p = await vereisProfiel();
  const supabase = await maakServerClient();
  await supabase.from("profielen").update({ logo_pad: null }).eq("id", p.id);
  await verwijderLogo(supabase, p.logo_pad);
  revalidatePath("/", "layout");
  redirect(metMelding("/account", "ok", "Organisatielogo verwijderd."));
}

export async function accountVerwijderen(fd: FormData) {
  const p = await vereisProfiel();
  if (String(fd.get("bevestiging") ?? "").trim().toUpperCase() !== "VERWIJDER") {
    redirect(metMelding("/account", "fout", "Typ VERWIJDER om te bevestigen."));
  }
  if (p.rol === "beheerder") redirect(metMelding("/account", "fout", "Een beheerdersaccount kan zichzelf niet verwijderen."));
  const admin = maakAdminClient();
  if (!admin) redirect(metMelding("/account", "fout", "Verwijderen is op deze server niet ingesteld. Neem contact op met de beheerder."));
  const supabase = await maakServerClient();
  // logo's in de opslag opruimen (AVG)
  const { data: bestanden } = await admin.storage.from("logos").list(p.id, { limit: 1000 });
  if (bestanden?.length) await admin.storage.from("logos").remove(bestanden.map((b) => `${p.id}/${b.name}`));
  await supabase.auth.signOut();
  // verwijdert het account; via 'on delete cascade' ook profiel, toernooien, spelers en resultaten
  await admin.auth.admin.deleteUser(p.id);
  redirect(metMelding("/inloggen", "ok", "Je account en alle bijbehorende gegevens zijn verwijderd."));
}

export async function blokkeren(id: string, blok: boolean) {
  const ik = await vereisBeheerder();
  if (id === ik.id) redirect(metMelding("/beheer", "fout", "Je kunt jezelf niet blokkeren."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase
    .from("profielen")
    .update({ geblokkeerd_op: blok ? new Date().toISOString() : null })
    .eq("id", id)
    .select("email");
  if (error || !data?.length) redirect(metMelding("/beheer", "fout", "Wijzigen mislukt."));
  // Ook in de authenticatie blokkeren, zodat inloggen en lopende sessies stoppen
  const admin = maakAdminClient();
  if (admin) await admin.auth.admin.updateUserById(id, { ban_duration: blok ? "876000h" : "none" });
  revalidatePath("/beheer");
  redirect(metMelding("/beheer", "ok", `${data[0].email} is ${blok ? "geblokkeerd" : "gedeblokkeerd"}.`));
}
