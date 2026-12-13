import { datumLang } from "@/lib/tijd";
import { euro } from "@/lib/toernooi";

/** Kop van de openbare pagina's: organisatie, toernooinaam, datum, locatie, inschrijfgeld. */
export function ToernooiKop({ i }: { i: { organisatie: string; naam: string; datum: string; starttijd: string | null; locatie: string; inschrijfgeld_centen: number } }) {
  return (
    <header className="mb-5 text-center">
      {i.organisatie && <p className="text-lg font-semibold text-gedempt">{i.organisatie}</p>}
      <h1 className="text-3xl leading-tight font-black md:text-4xl">{i.naam}</h1>
      <p className="mt-2 text-lg first-letter:uppercase">{datumLang(i.datum)}{i.starttijd ? `, aanvang ${i.starttijd.slice(0, 5)} uur` : ""}</p>
      {i.locatie && <p className="text-lg">📍 {i.locatie}</p>}
      <p className="text-lg">{i.inschrijfgeld_centen ? `Inschrijfgeld ${euro(i.inschrijfgeld_centen)}` : "Gratis deelname"}</p>
    </header>
  );
}
