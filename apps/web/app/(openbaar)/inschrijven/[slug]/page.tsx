import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { haalInschrijfInfo } from "@/lib/inschrijfpagina";
import { openbaarInschrijven } from "@/lib/acties/inschrijvingen";
import { Meldingen } from "@/components/meldingen";
import { ToernooiKop } from "@/components/toernooi-kop";
import { tijdstipKort } from "@/lib/tijd";

export async function generateMetadata({ params }: PageProps<"/inschrijven/[slug]">): Promise<Metadata> {
  const i = await haalInschrijfInfo((await params).slug);
  return { title: i ? `Inschrijven: ${i.naam}` : "Inschrijven", robots: { index: false } };
}

export default async function Inschrijven({ params, searchParams }: PageProps<"/inschrijven/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const i = await haalInschrijfInfo(slug);
  if (!i) notFound();
  const vrij = i.max_deelnemers ? Math.max(0, i.max_deelnemers - i.aangemeld) : null;
  const koppels = i.type === "koppels";
  return (
    <>
      <ToernooiKop i={i} />
      <div className="kaart">
        {!i.open ? (
          <div className="text-center">
            <h2 className="mb-2 text-xl font-bold">{i.status === "concept" ? "De inschrijving is nog niet geopend" : "De inschrijving is gesloten"}</h2>
            <p className="text-gedempt">{i.status === "concept" ? "Kom later terug of vraag de organisatie wanneer je je kunt inschrijven." : "Je kunt je niet meer online inschrijven. Misschien is er op de dag zelf nog plek: vraag het de organisatie."}</p>
          </div>
        ) : (
          <>
            <h2 className="mb-1 text-xl font-bold">{koppels ? "Inschrijven als koppel" : "Inschrijven"}</h2>
            <p className="mb-4 text-gedempt">
              {i.vol
                ? "Het toernooi is vol. Je kunt je inschrijven voor de wachtlijst; komt er een plek vrij, dan schuif je automatisch door."
                : vrij !== null
                  ? `Nog ${vrij} plek${vrij === 1 ? "" : "ken"} vrij.`
                  : koppels ? `${i.aangemeld} koppel${i.aangemeld === 1 ? "" : "s"} ingeschreven.` : `${i.aangemeld} speler${i.aangemeld === 1 ? "" : "s"} ingeschreven.`}
              {i.inschrijving_sluit_op ? ` Inschrijven kan tot ${tijdstipKort(i.inschrijving_sluit_op)}.` : ""}
            </p>
            <Meldingen fout={sp.fout} />
            <form action={openbaarInschrijven.bind(null, slug)} className="space-y-4">
              {koppels ? (
                <div className="grid gap-4 sm:grid-cols-2" data-koppel-velden>
                  <div>
                    <label className="label" htmlFor="naam1">Speler 1 (voor- en achternaam)</label>
                    <input className="invoer text-lg" id="naam1" name="naam1" required maxLength={80} autoComplete="name" />
                  </div>
                  <div>
                    <label className="label" htmlFor="naam2">Speler 2 (voor- en achternaam)</label>
                    <input className="invoer text-lg" id="naam2" name="naam2" required maxLength={80} autoComplete="off" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor="team">Teamnaam (optioneel)</label>
                    <input className="invoer" id="team" name="team" maxLength={60} autoComplete="off" placeholder="Leeg laten: jullie namen, bijv. Jan & Piet" />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="label" htmlFor="naam">Naam (voor- en achternaam)</label>
                  <input className="invoer text-lg" id="naam" name="naam" required maxLength={80} autoComplete="name" />
                </div>
              )}
              <div>
                <label className="label" htmlFor="email">E-mailadres</label>
                <input className="invoer" id="email" name="email" type="email" required autoComplete="email" />
                <p className="mt-1 text-sm text-gedempt">{koppels ? "Eén e-mailadres per koppel. Je ontvangt een bevestiging met een link om af te melden." : "Je ontvangt een bevestiging met een link om je af te melden."}</p>
              </div>
              <div>
                <label className="label" htmlFor="telefoon">Telefoonnummer (optioneel)</label>
                <input className="invoer" id="telefoon" name="telefoon" type="tel" autoComplete="tel" maxLength={30} />
              </div>
              {/* honeypot tegen spambots: onzichtbaar voor mensen */}
              <div className="hidden" aria-hidden>
                <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
              <label className="flex items-start gap-3">
                <input type="checkbox" name="akkoord" required className="mt-1 size-5 shrink-0 accent-accent" />
                <span className="text-sm text-gedempt">
                  {koppels ? <>Wij geven {i.organisatie || "de organisatie"} toestemming om onze namen en contactgegevens te gebruiken voor dit toernooi. Onze namen kunnen zichtbaar zijn in schema&apos;s en uitslagen.</> : <>Ik geef {i.organisatie || "de organisatie"} toestemming om mijn naam en contactgegevens te gebruiken voor dit toernooi. Mijn naam kan zichtbaar zijn in schema&apos;s en uitslagen.</>}
                </span>
              </label>
              <button className="knop-primair w-full text-lg">{i.vol ? "Op de wachtlijst" : "Inschrijven"}</button>
            </form>
          </>
        )}
      </div>
    </>
  );
}
