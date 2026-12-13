import "server-only";
import { maakAdminClient } from "@/lib/supabase/admin";
import { maakServerClient } from "@/lib/supabase/server";
import { verstuurMail } from "@/lib/mail";
import { bevestigingMail, doorgeschovenMail, type MailToernooi } from "@/lib/mail-sjablonen";
import { siteUrl } from "@/lib/veilig";

type Rij = {
  id: string; status: string; wachtlijst_positie: number | null; email: string | null; afmeld_token: string;
  personen: { naam: string } | null;
  toernooien: { naam: string; datum: string; starttijd: string | null; locatie: string; inschrijfgeld_centen: number; profielen: { naam: string; organisatie_naam: string; email: string } | null } | null;
};

/** Haalt de gegevens voor mails op. Met de service-rol (nodig voor openbare acties), anders met de sessie van de gebruiker. */
async function laad(ids: string[]): Promise<Rij[]> {
  if (!ids.length) return [];
  const db = maakAdminClient() ?? (await maakServerClient());
  const { data, error } = await db
    .from("inschrijvingen")
    .select("id, status, wachtlijst_positie, email, afmeld_token, personen(naam), toernooien(naam, datum, starttijd, locatie, inschrijfgeld_centen, profielen!toernooien_eigenaar_id_fkey(naam, organisatie_naam, email))")
    .in("id", ids);
  if (error) console.error("Mailgegevens ophalen mislukt:", error.message);
  return (data ?? []) as unknown as Rij[];
}

function toernooi(r: Rij): MailToernooi {
  const t = r.toernooien!;
  return { naam: t.naam, datum: t.datum, starttijd: t.starttijd, locatie: t.locatie, inschrijfgeld_centen: t.inschrijfgeld_centen, organisatie: t.profielen?.organisatie_naam || t.profielen?.naam || "De organisatie" };
}

export async function mailBevestiging(id: string): Promise<boolean> {
  const [r] = await laad([id]);
  if (!r?.email || !r.toernooien) return false;
  const m = bevestigingMail({
    naam: r.personen?.naam ?? "",
    t: toernooi(r),
    status: r.status === "wachtlijst" ? "wachtlijst" : "aangemeld",
    positie: r.wachtlijst_positie,
    afmeldUrl: `${siteUrl()}/afmelden/${r.afmeld_token}`,
  });
  return verstuurMail({ aan: r.email, onderwerp: m.onderwerp, html: m.html, tekst: m.tekst, antwoordAan: r.toernooien.profielen?.email });
}

/** Mail aan spelers die van de wachtlijst zijn doorgeschoven. */
export async function mailDoorgeschoven(ids: string[]): Promise<void> {
  for (const r of await laad(ids)) {
    if (!r.email || !r.toernooien) continue;
    const m = doorgeschovenMail({ naam: r.personen?.naam ?? "", t: toernooi(r), afmeldUrl: `${siteUrl()}/afmelden/${r.afmeld_token}` });
    await verstuurMail({ aan: r.email, onderwerp: m.onderwerp, html: m.html, tekst: m.tekst, antwoordAan: r.toernooien.profielen?.email });
  }
}
