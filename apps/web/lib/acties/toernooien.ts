"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { leesToernooiFormulier, type ToernooiStatus } from "@/lib/toernooi";
import { metMelding, siteUrl } from "@/lib/veilig";
import { mailDoorgeschoven } from "@/lib/mail-versturen";
import { verstuurMail } from "@/lib/mail";
import { uitnodigingMail } from "@/lib/mail-sjablonen";
import { eindresultaten, isGeldigeStand, normaliseer } from "@dart/logica";

const UUID = /^[0-9a-f-]{36}$/i;

/** Leesbare melding bij een mislukte opslag (o.a. een korte link die al bezet is). */
function opslagFout(error: { code?: string; message: string } | null): string {
  if (error?.code === "23505" && error.message.includes("korte_naam")) return "Deze korte link is al in gebruik; kies een andere.";
  if (error?.code === "23514" && error.message.includes("korte_naam")) return "Deze korte link kan niet; kies een andere.";
  return error?.message ?? "onbekende fout";
}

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
  if (error || !data) redirect(metMelding(terug, "fout", "Opslaan mislukt: " + opslagFout(error)));
  if (kopie && UUID.test(kopie)) {
    // schermindeling en sponsorkeuze gaan mee met de kopie
    const [{ data: bron }, { data: sp }] = await Promise.all([
      supabase.from("toernooien").select("scherm").eq("id", kopie).maybeSingle(),
      supabase.from("toernooi_sponsoren").select("sponsor_id, hoofdsponsor").eq("toernooi_id", kopie).order("volgorde"),
    ]);
    if (bron?.scherm) await supabase.from("toernooien").update({ scherm: bron.scherm }).eq("id", data.id);
    if (sp?.length) {
      await supabase.rpc("toernooi_sponsoren_zetten", {
        p_toernooi: data.id, p_sponsoren: sp.map((x) => x.sponsor_id), p_hoofdsponsor: sp.find((x) => x.hoofdsponsor)?.sponsor_id ?? null,
      });
    }
  }
  revalidatePath("/dashboard");
  redirect(metMelding(`/toernooien/${data.id}`, "ok", "Toernooi aangemaakt."));
}

export async function toernooiBijwerken(id: string, fd: FormData) {
  await vereisProfiel();
  const r = leesToernooiFormulier(fd);
  if ("fout" in r) redirect(metMelding(`/toernooien/${id}/bewerken`, "fout", r.fout));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.from("toernooien").update(r.gegevens).eq("id", id).select("id");
  if (error || !data?.length) redirect(metMelding(`/toernooien/${id}/bewerken`, "fout", "Opslaan mislukt" + (error ? ": " + opslagFout(error) : ": geen rechten om dit toernooi te wijzigen.")));
  // meer plekken? dan schuift de wachtlijst door (met mail)
  const { data: door } = await supabase.rpc("wachtlijst_bijwerken", { p_toernooi: id });
  const n = (door as string[] | null)?.length ?? 0;
  await mailDoorgeschoven((door as string[]) ?? []);
  revalidatePath("/dashboard");
  revalidatePath(`/toernooien/${id}`, "layout");
  redirect(metMelding(`/toernooien/${id}`, "ok", "Wijzigingen opgeslagen." + (n ? ` ${n} speler(s) van de wachtlijst doorgeschoven en gemaild.` : "")));
}

export async function toernooiStatusZetten(id: string, status: ToernooiStatus) {
  await vereisProfiel();
  const supabase = await maakServerClient();
  if (status === "afgerond") {
    // afronden met de knop: eindresultaten uit de wedstrijdtafel vastleggen (zoals afronden in de wedstrijdtafel)
    const { data: rij } = await supabase.from("toernooi_stand").select("stand").eq("toernooi_id", id).maybeSingle();
    if (rij && isGeldigeStand(rij.stand)) {
      const st = normaliseer(rij.stand);
      if (st.players.length) {
        const { error } = await supabase.rpc("toernooi_afronden", { p_toernooi: id, p_resultaten: eindresultaten(st) });
        if (error) redirect(metMelding(`/toernooien/${id}`, "fout", "Afronden mislukt: " + error.message));
      }
    }
  }
  // afronden ongedaan maken wist de resultaten in de database (ze tellen dan niet meer mee bij de spelers)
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
  revalidatePath("/spelers");
  revalidatePath("/historie");
  redirect(metMelding("/dashboard", "ok", "Toernooi verwijderd, met alle inschrijvingen, uitslagen en statistieken."));
}

export async function medewerkerUitnodigen(id: string, fd: FormData) {
  const p = await vereisProfiel();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const terug = `/toernooien/${id}`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(metMelding(terug, "fout", "Vul een geldig e-mailadres in."));
  if (email === p.email.toLowerCase()) redirect(metMelding(terug, "fout", "Je kunt jezelf niet uitnodigen."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.from("uitnodigingen").insert({ toernooi_id: id, email, aangemaakt_door: p.id }).select("token, toernooien(naam)").single();
  if (error || !data) redirect(metMelding(terug, "fout", "Uitnodigen mislukt: alleen de organisator kan medewerkers uitnodigen."));
  const m = uitnodigingMail({
    organisatie: p.organisatie_naam || p.naam || p.email,
    toernooi: (data.toernooien as unknown as { naam: string } | null)?.naam ?? "",
    url: `${siteUrl()}/uitnodiging/${data.token}`,
  });
  const gemaild = await verstuurMail({ aan: email, onderwerp: m.onderwerp, html: m.html, tekst: m.tekst, antwoordAan: p.email });
  revalidatePath(terug);
  redirect(metMelding(terug, "ok", gemaild ? `Uitnodiging gemaild naar ${email}. Je kunt de link ook zelf kopiëren.` : `Uitnodiging voor ${email} aangemaakt, maar de mail kon niet worden verstuurd. Kopieer de link en stuur hem zelf door.`));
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
