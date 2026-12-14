import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { sponsorBijwerken, sponsorToevoegen, sponsorVerwijderen } from "@/lib/acties/sponsoren";
import { Meldingen } from "@/components/meldingen";
import { BevestigKnop } from "@/components/bevestig-knop";
import { logoUrl } from "@/lib/logo";

export const metadata = { title: "Sponsoren" };

type Sponsor = { id: string; naam: string; website: string | null; logo_pad: string; toernooi_sponsoren: { toernooi_id: string }[] };
const ACCEPT = "image/png,image/jpeg,image/svg+xml,image/webp";

/** Sponsorbibliotheek van de organisator. Per toernooi kies je bij Publieksscherm welke getoond worden. */
export default async function Sponsoren({ searchParams }: PageProps<"/sponsoren">) {
  const p = await vereisProfiel();
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const { data } = await supabase.from("sponsoren").select("id, naam, website, logo_pad, toernooi_sponsoren(toernooi_id)").eq("eigenaar_id", p.id).order("naam");
  const lijst = (data ?? []) as Sponsor[];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Sponsoren</h1>
        <p className="text-gedempt">Je sponsorbibliotheek. Per toernooi kies je bij <b>Publieksscherm</b> welke sponsoren in beeld komen en wie de hoofdsponsor is.</p>
      </div>
      <Meldingen fout={sp.fout} ok={sp.ok} />

      <section className="kaart">
        <h2 className="mb-3 text-lg font-bold">Sponsor toevoegen</h2>
        <form action={sponsorToevoegen} className="grid gap-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end" data-sponsor-toevoegen>
          <div>
            <label className="label" htmlFor="naam">Naam</label>
            <input className="invoer" id="naam" name="naam" required maxLength={120} />
          </div>
          <div>
            <label className="label" htmlFor="website">Website (optioneel)</label>
            <input className="invoer" id="website" name="website" inputMode="url" placeholder="www.voorbeeld.nl" maxLength={300} />
          </div>
          <div>
            <label className="label" htmlFor="logo">Logo (PNG, JPG, SVG of WebP, max. 2 MB)</label>
            <input className="invoer py-2" id="logo" name="logo" type="file" accept={ACCEPT} required />
          </div>
          <button className="knop-primair">Toevoegen</button>
        </form>
        <p className="mt-2 text-sm text-gedempt">Tip: een logo met een transparante achtergrond (PNG of SVG) staat het mooist op het donkere scherm.</p>
      </section>

      {lijst.length === 0 ? (
        <p className="kaart text-gedempt">Nog geen sponsoren. Voeg hierboven je eerste sponsor toe.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-sponsoren>
          {lijst.map((s) => (
            <section key={s.id} className="kaart flex flex-col gap-3" data-sponsor={s.naam}>
              <div className="flex h-28 items-center justify-center rounded-xl bg-[#0b1117] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(s.logo_pad)!} alt={`Logo ${s.naam}`} className="max-h-full max-w-full object-contain" />
              </div>
              <div>
                <p className="text-lg font-bold">{s.naam}</p>
                {s.website && <a className="link break-all text-sm" href={s.website} target="_blank" rel="noopener noreferrer">{s.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>}
                <p className="text-sm text-gedempt">{s.toernooi_sponsoren.length ? `Gekozen bij ${s.toernooi_sponsoren.length} toernooi${s.toernooi_sponsoren.length === 1 ? "" : "en"}` : "Nog bij geen toernooi gekozen"}</p>
              </div>
              <details>
                <summary className="cursor-pointer font-semibold">Wijzigen</summary>
                <form action={sponsorBijwerken.bind(null, s.id)} className="mt-3 space-y-3">
                  <input className="invoer" name="naam" defaultValue={s.naam} required maxLength={120} aria-label="Naam" />
                  <input className="invoer" name="website" defaultValue={s.website ?? ""} placeholder="Website (optioneel)" maxLength={300} aria-label="Website" />
                  <div>
                    <label className="label" htmlFor={`logo-${s.id}`}>Nieuw logo (laat leeg om te houden)</label>
                    <input className="invoer py-2" id={`logo-${s.id}`} name="logo" type="file" accept={ACCEPT} />
                  </div>
                  <button className="knop-klein">Opslaan</button>
                </form>
              </details>
              <form action={sponsorVerwijderen.bind(null, s.id)} className="mt-auto">
                <BevestigKnop vraag={`${s.naam} verwijderen? De sponsor verdwijnt ook uit alle toernooien.`} className="knop-gevaar knop-klein">Verwijderen</BevestigKnop>
              </form>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
