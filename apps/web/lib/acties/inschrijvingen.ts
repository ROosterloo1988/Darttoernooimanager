"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { metMelding } from "@/lib/veilig";
import { mailBevestiging, mailDoorgeschoven } from "@/lib/mail-versturen";
import { INSCHRIJVING_VELDEN, METHODES, type Inschrijving, type InschrijvingStatus } from "@/lib/inschrijving";

const foutTekst = (m: string) => (m.includes("Geen toegang") ? "Je hebt geen rechten voor deze actie." : m);
const ververs = (t: string) => {
  revalidatePath(`/toernooien/${t}`, "layout");
};

// ============ OPENBAAR ============

export async function openbaarInschrijven(slug: string, fd: FormData) {
  const terug = `/inschrijven/${slug}`;
  if (String(fd.get("website") ?? "") !== "") redirect(terug); // honeypot tegen spambots
  if (fd.get("akkoord") !== "on") redirect(metMelding(terug, "fout", "Geef toestemming voor het gebruik van je gegevens voor dit toernooi."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("inschrijven", {
    p_slug: slug,
    p_naam: String(fd.get("naam") ?? ""),
    p_email: String(fd.get("email") ?? ""),
    p_telefoon: String(fd.get("telefoon") ?? ""),
  });
  if (error) redirect(metMelding(terug, "fout", error.message));
  const r = (data as { inschrijving_id: string; status: string; wachtlijst_positie: number | null }[])[0];
  const gemaild = await mailBevestiging(r.inschrijving_id);
  const q = new URLSearchParams({ status: r.status, ...(r.wachtlijst_positie ? { positie: String(r.wachtlijst_positie) } : {}), mail: gemaild ? "1" : "0" });
  redirect(`${terug}/bedankt?${q}`);
}

export async function openbaarAfmelden(token: string) {
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("afmelden_via_token", { p_token: token });
  if (error) redirect(metMelding(`/afmelden/${token}`, "fout", error.message));
  await mailDoorgeschoven((data as string[]) ?? []);
  redirect(metMelding(`/afmelden/${token}`, "ok", "Je bent afgemeld. Bedankt voor het doorgeven!"));
}

// ============ BEDIENEN (organisator en medewerkers) ============

export async function inschrijvingenOphalen(toernooiId: string): Promise<Inschrijving[]> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data } = await supabase.from("inschrijvingen").select(INSCHRIJVING_VELDEN).eq("toernooi_id", toernooiId).returns<Inschrijving[]>();
  return data ?? [];
}

export async function spelerToevoegen(toernooiId: string, fd: FormData) {
  await vereisProfiel();
  const terug = `/toernooien/${toernooiId}/inschrijvingen`;
  const methode = String(fd.get("methode") ?? "");
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("inschrijving_toevoegen", {
    p_toernooi: toernooiId,
    p_naam: String(fd.get("naam") ?? ""),
    p_email: String(fd.get("email") ?? ""),
    p_telefoon: String(fd.get("telefoon") ?? ""),
    p_ter_plekke: false,
    p_betaald_methode: methode in METHODES ? methode : null,
  });
  if (error) redirect(metMelding(terug, "fout", foutTekst(error.message)));
  let melding = "Speler toegevoegd.";
  if (fd.get("mailen") === "on" && String(fd.get("email") ?? "").trim()) {
    melding += (await mailBevestiging(data as string)) ? " Bevestigingsmail verstuurd." : " De bevestigingsmail kon niet worden verstuurd.";
  }
  ververs(toernooiId);
  redirect(metMelding(terug, "ok", melding));
}

export type ActieResultaat = { ok: true; id?: string } | { ok: false; fout: string };

export async function terPlekkeToevoegen(toernooiId: string, invoer: { naam: string; email?: string; telefoon?: string; methode?: string | null }): Promise<ActieResultaat> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("inschrijving_toevoegen", {
    p_toernooi: toernooiId,
    p_naam: invoer.naam,
    p_email: invoer.email ?? "",
    p_telefoon: invoer.telefoon ?? "",
    p_ter_plekke: true,
    p_betaald_methode: invoer.methode && invoer.methode in METHODES ? invoer.methode : null,
  });
  if (error) return { ok: false, fout: foutTekst(error.message) };
  ververs(toernooiId);
  return { ok: true, id: data as string };
}

export async function aanwezigZetten(toernooiId: string, id: string, aanwezig: boolean): Promise<ActieResultaat> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("inschrijving_aanwezig", { p_id: id, p_aanwezig: aanwezig });
  if (error) return { ok: false, fout: foutTekst(error.message) };
  ververs(toernooiId);
  return { ok: true };
}

export async function betaaldZetten(toernooiId: string, id: string, methode: string | null): Promise<ActieResultaat> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = methode
    ? await supabase.rpc("betaling_registreren", { p_id: id, p_methode: methode in METHODES ? methode : "contant" })
    : await supabase.rpc("betaling_ongedaan", { p_id: id });
  if (error) return { ok: false, fout: foutTekst(error.message) };
  ververs(toernooiId);
  return { ok: true };
}

export async function statusZetten(toernooiId: string, id: string, status: InschrijvingStatus): Promise<ActieResultaat> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("inschrijving_status", { p_id: id, p_status: status });
  if (error) return { ok: false, fout: foutTekst(error.message) };
  await mailDoorgeschoven((data as string[]) ?? []);
  ververs(toernooiId);
  return { ok: true };
}

export async function inschrijvingBewerken(toernooiId: string, id: string, fd: FormData) {
  await vereisProfiel();
  const terug = `/toernooien/${toernooiId}/inschrijvingen`;
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("inschrijving_bewerken", {
    p_id: id,
    p_naam: String(fd.get("naam") ?? ""),
    p_email: String(fd.get("email") ?? ""),
    p_telefoon: String(fd.get("telefoon") ?? ""),
  });
  if (error) redirect(metMelding(terug, "fout", foutTekst(error.message)));
  ververs(toernooiId);
  redirect(metMelding(terug, "ok", "Gegevens bijgewerkt."));
}

export async function inschrijvingVerwijderen(toernooiId: string, id: string) {
  await vereisProfiel();
  const terug = `/toernooien/${toernooiId}/inschrijvingen`;
  const supabase = await maakServerClient();
  const { data } = await supabase.from("inschrijvingen").delete().eq("id", id).select("id");
  if (!data?.length) redirect(metMelding(terug, "fout", "Alleen de organisator kan een inschrijving verwijderen."));
  const { data: door } = await supabase.rpc("wachtlijst_bijwerken", { p_toernooi: toernooiId });
  await mailDoorgeschoven((door as string[]) ?? []);
  ververs(toernooiId);
  redirect(metMelding(terug, "ok", "Inschrijving verwijderd."));
}

export async function contactgegevensWissen(toernooiId: string) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { data, error } = await supabase.rpc("contactgegevens_wissen", { p_toernooi: toernooiId });
  if (error) redirect(metMelding(`/toernooien/${toernooiId}`, "fout", foutTekst(error.message)));
  ververs(toernooiId);
  redirect(metMelding(`/toernooien/${toernooiId}`, "ok", `Contactgegevens van ${data} inschrijving(en) gewist.`));
}
