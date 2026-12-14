"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { maakServerClient } from "@/lib/supabase/server";
import { vereisProfiel } from "@/lib/auth";
import { metMelding } from "@/lib/veilig";
import { controleerLogo, uploadLogo, verwijderLogo } from "@/lib/upload";

const TERUG = "/sponsoren";
const UUID = /^[0-9a-f-]{36}$/i;

function leesSponsor(fd: FormData): { fout: string } | { naam: string; website: string | null } {
  const naam = String(fd.get("naam") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!naam) return { fout: "Vul de naam van de sponsor in." };
  let website = String(fd.get("website") ?? "").trim();
  if (website && !/^https?:\/\//i.test(website)) website = "https://" + website;
  if (website) {
    try {
      const u = new URL(website);
      if (!["http:", "https:"].includes(u.protocol) || !u.hostname.includes(".")) throw new Error();
      website = u.toString().slice(0, 300);
    } catch {
      return { fout: "Dit is geen geldig websiteadres." };
    }
  }
  return { naam, website: website || null };
}

export async function sponsorToevoegen(fd: FormData) {
  const p = await vereisProfiel();
  const g = leesSponsor(fd);
  if ("fout" in g) redirect(metMelding(TERUG, "fout", g.fout));
  const logo = await controleerLogo(fd.get("logo"));
  if ("fout" in logo) redirect(metMelding(TERUG, "fout", logo.fout));
  const supabase = await maakServerClient();
  const up = await uploadLogo(supabase, p.id, "sponsor", logo);
  if ("fout" in up) redirect(metMelding(TERUG, "fout", up.fout));
  const { error } = await supabase.from("sponsoren").insert({ eigenaar_id: p.id, naam: g.naam, website: g.website, logo_pad: up.pad });
  if (error) {
    await verwijderLogo(supabase, up.pad);
    redirect(metMelding(TERUG, "fout", "Opslaan mislukt: " + error.message));
  }
  revalidatePath(TERUG);
  redirect(metMelding(TERUG, "ok", `Sponsor ${g.naam} toegevoegd.`));
}

export async function sponsorBijwerken(id: string, fd: FormData) {
  const p = await vereisProfiel();
  if (!UUID.test(id)) redirect(TERUG);
  const g = leesSponsor(fd);
  if ("fout" in g) redirect(metMelding(TERUG, "fout", g.fout));
  const supabase = await maakServerClient();
  const { data: oud } = await supabase.from("sponsoren").select("logo_pad").eq("id", id).maybeSingle();
  if (!oud) redirect(metMelding(TERUG, "fout", "Sponsor niet gevonden."));
  const wijziging: { naam: string; website: string | null; logo_pad?: string } = { naam: g.naam, website: g.website };
  const bestand = fd.get("logo");
  if (bestand && typeof bestand !== "string" && bestand.size > 0) {
    const logo = await controleerLogo(bestand);
    if ("fout" in logo) redirect(metMelding(TERUG, "fout", logo.fout));
    const up = await uploadLogo(supabase, p.id, "sponsor", logo);
    if ("fout" in up) redirect(metMelding(TERUG, "fout", up.fout));
    wijziging.logo_pad = up.pad;
  }
  const { data, error } = await supabase.from("sponsoren").update(wijziging).eq("id", id).select("id");
  if (error || !data?.length) {
    if (wijziging.logo_pad) await verwijderLogo(supabase, wijziging.logo_pad);
    redirect(metMelding(TERUG, "fout", "Opslaan mislukt" + (error ? ": " + error.message : ".")));
  }
  if (wijziging.logo_pad) await verwijderLogo(supabase, oud.logo_pad);
  revalidatePath(TERUG);
  redirect(metMelding(TERUG, "ok", `Sponsor ${g.naam} bijgewerkt.`));
}

export async function sponsorVerwijderen(id: string) {
  await vereisProfiel();
  if (!UUID.test(id)) redirect(TERUG);
  const supabase = await maakServerClient();
  const { data } = await supabase.from("sponsoren").delete().eq("id", id).select("naam, logo_pad");
  if (!data?.length) redirect(metMelding(TERUG, "fout", "Verwijderen mislukt."));
  await verwijderLogo(supabase, data[0].logo_pad);
  revalidatePath(TERUG);
  redirect(metMelding(TERUG, "ok", `Sponsor ${data[0].naam} verwijderd (ook uit alle toernooien).`));
}
