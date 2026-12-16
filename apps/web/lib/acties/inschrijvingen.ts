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
  const koppel = fd.has("naam1");
  const { data, error } = koppel
    ? await supabase.rpc("inschrijven_koppel", {
        p_slug: slug,
        p_naam1: String(fd.get("naam1") ?? ""),
        p_naam2: String(fd.get("naam2") ?? ""),
        p_team: String(fd.get("team") ?? ""),
        p_email: String(fd.get("email") ?? ""),
        p_telefoon: String(fd.get("telefoon") ?? ""),
      })
    : await supabase.rpc("inschrijven", {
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
  const koppel = fd.has("naam1");
  const gemeen = { p_toernooi: toernooiId, p_email: String(fd.get("email") ?? ""), p_telefoon: String(fd.get("telefoon") ?? ""), p_ter_plekke: false, p_betaald_methode: methode in METHODES ? methode : null };
  const { data, error } = koppel
    ? await supabase.rpc("koppel_toevoegen", { ...gemeen, p_naam1: String(fd.get("naam1") ?? ""), p_naam2: String(fd.get("naam2") ?? ""), p_team: String(fd.get("team") ?? "") })
    : await supabase.rpc("inschrijving_toevoegen", { ...gemeen, p_naam: String(fd.get("naam") ?? "") });
  if (error) redirect(metMelding(terug, "fout", foutTekst(error.message)));
  let melding = koppel ? "Koppel toegevoegd." : "Speler toegevoegd.";
  if (fd.get("mailen") === "on" && String(fd.get("email") ?? "").trim()) {
    melding += (await mailBevestiging(data as string)) ? " Bevestigingsmail verstuurd." : " De bevestigingsmail kon niet worden verstuurd.";
  }
  ververs(toernooiId);
  redirect(metMelding(terug, "ok", melding));
}

export type ActieResultaat = { ok: true; id?: string } | { ok: false; fout: string };

export async function terPlekkeToevoegen(
  toernooiId: string,
  invoer: { naam?: string; naam1?: string; naam2?: string; team?: string; email?: string; telefoon?: string; methode?: string | null },
): Promise<ActieResultaat> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const gemeen = {
    p_toernooi: toernooiId, p_email: invoer.email ?? "", p_telefoon: invoer.telefoon ?? "", p_ter_plekke: true,
    p_betaald_methode: invoer.methode && invoer.methode in METHODES ? invoer.methode : null,
  };
  const { data, error } = invoer.naam1 !== undefined
    ? await supabase.rpc("koppel_toevoegen", { ...gemeen, p_naam1: invoer.naam1, p_naam2: invoer.naam2 ?? "", p_team: invoer.team ?? "" })
    : await supabase.rpc("inschrijving_toevoegen", { ...gemeen, p_naam: invoer.naam ?? "" });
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

/** Eén speler van een koppel in- of uitchecken (het koppel is aanwezig als beide spelers er zijn). */
export async function lidAanwezigZetten(toernooiId: string, lidId: string, aanwezig: boolean): Promise<ActieResultaat> {
  await vereisProfiel();
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("lid_aanwezig", { p_lid: lidId, p_aanwezig: aanwezig });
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

export async function koppelBewerken(toernooiId: string, id: string, fd: FormData) {
  await vereisProfiel();
  const terug = `/toernooien/${toernooiId}/inschrijvingen`;
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("koppel_bewerken", {
    p_id: id,
    p_naam1: String(fd.get("naam1") ?? ""),
    p_naam2: String(fd.get("naam2") ?? ""),
    p_team: String(fd.get("team") ?? ""),
    p_email: String(fd.get("email") ?? ""),
    p_telefoon: String(fd.get("telefoon") ?? ""),
  });
  if (error) redirect(metMelding(terug, "fout", foutTekst(error.message)));
  ververs(toernooiId);
  redirect(metMelding(terug, "ok", "Koppel bijgewerkt."));
}

/** Speler binnen een koppel vervangen (vóór of tijdens het toernooi); de oude speler blijft in de historie. */
export async function spelerVervangen(toernooiId: string, id: string, fd: FormData) {
  await vereisProfiel();
  const terug = `/toernooien/${toernooiId}/inschrijvingen`;
  const positie = Number(fd.get("positie"));
  const naam = String(fd.get("naam") ?? "").trim();
  if (![1, 2].includes(positie) || !naam) redirect(metMelding(terug, "fout", "Kies welke speler je vervangt en vul de naam van de invaller in."));
  const supabase = await maakServerClient();
  const { error } = await supabase.rpc("koppel_speler_vervangen", { p_id: id, p_positie: positie, p_naam: naam });
  if (error) redirect(metMelding(terug, "fout", foutTekst(error.message)));
  ververs(toernooiId);
  redirect(metMelding(terug, "ok", `Speler vervangen door ${naam}.`));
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
