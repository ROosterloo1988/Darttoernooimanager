import { datumLang } from "@/lib/tijd";
import { inschrijfgeldTekst } from "@/lib/toernooi";
import { logoUrl } from "@/lib/logo";

/** Kop van de openbare pagina's: organisatie, toernooinaam, datum, locatie, inschrijfgeld. */
export function ToernooiKop({ i }: { i: { organisatie: string; logo_pad?: string | null; naam: string; datum: string; starttijd: string | null; locatie: string; inschrijfgeld_centen: number; type?: string; inschrijfgeld_per?: string } }) {
  return (
    <header className="mb-6 animate-verschijn text-center">
      {i.logo_pad && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl(i.logo_pad)!} alt={i.organisatie ? `Logo ${i.organisatie}` : "Logo"} className="mx-auto mb-4 max-h-24 max-w-[60%] object-contain drop-shadow-[0_10px_30px_rgb(0_0_0/.5)]" data-organisatielogo />
      )}
      {i.organisatie && <p className="text-base font-bold tracking-wide text-accent">{i.organisatie}</p>}
      <h1 className="mt-1 text-[clamp(1.9rem,8.5vw,3rem)] leading-[1.05] font-black tracking-tight break-words hyphens-auto">{i.naam}</h1>
      <div className="mt-4 flex flex-wrap justify-center gap-2 text-base">
        <p className="inline-flex items-baseline gap-1.5 rounded-2xl bg-white/[0.06] px-3.5 py-1.5 text-left ring-1 ring-white/10"><span aria-hidden>🗓</span><span className="block first-letter:uppercase">{datumLang(i.datum)}{i.starttijd ? `, aanvang ${i.starttijd.slice(0, 5)} uur` : ""}</span></p>
        {i.locatie && <p className="rounded-2xl bg-white/[0.06] px-3.5 py-1.5 ring-1 ring-white/10">📍 {i.locatie}</p>}
        <p className="rounded-2xl bg-accent/10 px-3.5 py-1.5 text-[#a7f3d0] ring-1 ring-accent/25">{i.inschrijfgeld_centen ? `Inschrijfgeld ${inschrijfgeldTekst(i)}` : "Gratis deelname"}</p>
      </div>
    </header>
  );
}
