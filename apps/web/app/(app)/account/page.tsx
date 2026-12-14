import { vereisProfiel } from "@/lib/auth";
import { accountVerwijderen, organisatieLogoOpslaan, organisatieLogoVerwijderen, profielOpslaan } from "@/lib/acties/account";
import { logoUrl } from "@/lib/logo";
import { wachtwoordInstellen } from "@/lib/acties/auth";
import { Meldingen } from "@/components/meldingen";

export const metadata = { title: "Account" };

export default async function Account({ searchParams }: PageProps<"/account">) {
  const p = await vereisProfiel();
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-bold">Account</h1>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <section className="kaart">
        <h2 className="mb-3 text-lg font-bold">Gegevens</h2>
        <form action={profielOpslaan} className="space-y-4">
          <div>
            <span className="label">E-mailadres</span>
            <p className="font-medium">{p.email}</p>
          </div>
          <div>
            <label className="label" htmlFor="naam">Naam</label>
            <input className="invoer" id="naam" name="naam" defaultValue={p.naam} required maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="organisatie_naam">Naam vereniging of organisatie</label>
            <input className="invoer" id="organisatie_naam" name="organisatie_naam" defaultValue={p.organisatie_naam} maxLength={120} />
            <p className="mt-1 text-sm text-gedempt">Getoond op inschrijfpagina&apos;s en het publieksscherm.</p>
          </div>
          <button className="knop-primair">Opslaan</button>
        </form>
      </section>
      <section className="kaart" data-organisatielogo>
        <h2 className="mb-1 text-lg font-bold">Organisatielogo</h2>
        <p className="mb-3 text-gedempt">Staat op je inschrijfpagina&apos;s, de poster en het publieksscherm (naast de toernooinaam).</p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-24 w-40 shrink-0 items-center justify-center rounded-xl bg-[#0b1117] p-2">
            {p.logo_pad ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl(p.logo_pad)!} alt="Organisatielogo" className="max-h-full max-w-full object-contain" />
            ) : <span className="text-sm text-gedempt">Geen logo</span>}
          </div>
          <form action={organisatieLogoOpslaan} className="flex flex-1 flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <label className="label" htmlFor="org-logo">{p.logo_pad ? "Ander logo kiezen" : "Logo kiezen"} (PNG, JPG, SVG of WebP, max. 2 MB)</label>
              <input className="invoer py-2" id="org-logo" name="logo" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" required />
            </div>
            <button className="knop-primair">Logo opslaan</button>
          </form>
          {p.logo_pad && (
            <form action={organisatieLogoVerwijderen}>
              <button className="knop-klein">Logo verwijderen</button>
            </form>
          )}
        </div>
      </section>
      <section className="kaart">
        <h2 className="mb-3 text-lg font-bold">Wachtwoord wijzigen</h2>
        <form action={wachtwoordInstellen} className="space-y-4">
          <input type="hidden" name="terug" value="/account" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="wachtwoord">Nieuw wachtwoord</label>
              <input className="invoer" id="wachtwoord" name="wachtwoord" type="password" autoComplete="new-password" minLength={8} required />
            </div>
            <div>
              <label className="label" htmlFor="wachtwoord2">Herhaal</label>
              <input className="invoer" id="wachtwoord2" name="wachtwoord2" type="password" autoComplete="new-password" minLength={8} required />
            </div>
          </div>
          <button className="knop">Wachtwoord wijzigen</button>
        </form>
      </section>
      {p.rol !== "beheerder" && (
        <section className="kaart border-[#5a2326]">
          <h2 className="mb-1 text-lg font-bold">Account verwijderen</h2>
          <p className="mb-3 text-gedempt">Verwijdert je account met al je toernooien, spelers en resultaten. Dit kan niet ongedaan gemaakt worden.</p>
          <form action={accountVerwijderen} className="flex flex-wrap gap-2">
            <input className="invoer max-w-xs" name="bevestiging" placeholder="Typ VERWIJDER" aria-label="Typ VERWIJDER om te bevestigen" autoComplete="off" />
            <button className="knop-gevaar">Account verwijderen</button>
          </form>
        </section>
      )}
    </div>
  );
}
