import { datumLang } from "@/lib/tijd";
import { inschrijfgeldTekst } from "@/lib/toernooi";
import { logoUrl } from "@/lib/logo";

/** Kop van de openbare pagina's: organisatie, toernooinaam, datum, locatie, inschrijfgeld. */
export function ToernooiKop({ i }: { i: { organisatie: string; logo_pad?: string | null; naam: string; datum: string; starttijd: string | null; locatie: string; inschrijfgeld_centen: number; type?: string; inschrijfgeld_per?: string } }) {
  return (
    <header className="mb-5 text-center">
      {i.logo_pad && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl(i.logo_pad)!} alt={i.organisatie ? `Logo ${i.organisatie}` : "Logo"} className="mx-auto mb-3 max-h-24 max-w-[60%] object-contain" data-organisatielogo />
      )}
      {i.organisatie && <p className="text-lg font-semibold text-gedempt">{i.organisatie}</p>}
      <h1 className="text-3xl leading-tight font-black md:text-4xl">{i.naam}</h1>
      <p className="mt-2 text-lg first-letter:uppercase">{datumLang(i.datum)}{i.starttijd ? `, aanvang ${i.starttijd.slice(0, 5)} uur` : ""}</p>
      {i.locatie && <p className="text-lg">📍 {i.locatie}</p>}
      <p className="text-lg">{i.inschrijfgeld_centen ? `Inschrijfgeld ${inschrijfgeldTekst(i)}` : "Gratis deelname"}</p>
    </header>
  );
}
