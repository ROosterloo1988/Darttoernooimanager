import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { maakServerClient } from "@/lib/supabase/server";
import { qrSvg } from "@/lib/qr";
import { QrMetLogo } from "@/components/qr-met-logo";
import { inschrijfLink, zonderProtocol } from "@/lib/links";
import { datumLang, tijdstipKort } from "@/lib/tijd";
import { inschrijfgeldTekst, mobielTekst } from "@/lib/toernooi";
import { PrintKnop } from "@/components/print-knop";
import { Dartbord } from "@/components/dartbord";
import { logoUrl } from "@/lib/logo";
import { haalInschrijfInfo } from "@/lib/inschrijfpagina";

export const metadata = { title: "Poster" };

type Sponsor = { naam: string; logo_pad: string };

// Alle maten in cqw (procent van de posterbreedte): scherm en A4-afdruk zien er hetzelfde uit.
const AFDRUK = `@media print {
  @page { size: A4 portrait; margin: 0; }
  main { padding: 0 !important; max-width: none !important; }
}`;

export default async function Poster({ params, searchParams }: PageProps<"/toernooien/[id]/poster">) {
  await vereisProfiel();
  const { id } = await params;
  const licht = (await searchParams).stijl === "licht";
  const t = await haalToernooi(id);
  if (!t) notFound();
  const url = inschrijfLink(t);
  const supabase = await maakServerClient();
  const [qr, info, { data: sp }] = await Promise.all([
    qrSvg(url, true),
    haalInschrijfInfo(t.publieke_slug),
    supabase.from("toernooi_sponsoren").select("hoofdsponsor, sponsoren(naam, logo_pad)").eq("toernooi_id", id).order("volgorde"),
  ]);
  // organisatie en logo van de eigenaar (ook als een medewerker de poster opent)
  const org = info?.organisatie ?? "", logo = info?.logo_pad ?? null;
  const keuze = (sp ?? []) as unknown as { hoofdsponsor: boolean; sponsoren: Sponsor | null }[];
  const hoofd = keuze.find((k) => k.hoofdsponsor)?.sponsoren ?? null;
  const overige = keuze.filter((k) => !k.hoofdsponsor && k.sponsoren).map((k) => k.sponsoren!);
  // titel zo groot mogelijk, maar het langste woord moet op één regel passen (88cqw breed)
  const langste = Math.max(...t.naam.split(/\s+/).map((w) => w.length), 1);
  const titelMaat = Math.min(t.naam.length > 30 ? 7.5 : 10.5, 88 / (langste * 0.68));
  const metSponsoren = keuze.some((k) => k.sponsoren);
  const veelSponsoren = keuze.filter((k) => k.sponsoren).length > 3;
  const opmerking = t.poster_opmerking?.trim() || null;
  // weinig ruimte: veel sponsoren, of een opmerking erbij -> kleiner dartbord, lagere kop, kleinere QR
  const krap = veelSponsoren || (!!opmerking && (metSponsoren || !!t.opgeven_telefoon));
  // opmerking én sponsoren: nog compacter
  const heelKrap = !!opmerking && metSponsoren;
  const pil = licht ? "bg-neutral-100 ring-1 ring-neutral-200" : "bg-white/12 ring-1 ring-white/20";
  const tijd = t.starttijd ? `${t.starttijd.slice(0, 5)} uur` : null;

  return (
    <>
      <style>{AFDRUK}</style>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <PrintKnop label="Poster afdrukken" />
        <Link className="knop" href={licht ? `/toernooien/${id}/poster` : `/toernooien/${id}/poster?stijl=licht`}>
          {licht ? "Donkere poster" : "Lichte poster (minder inkt)"}
        </Link>
        <span className="text-gedempt">A4, staand. Zet bij afdrukken &quot;Achtergrondafbeeldingen&quot; aan en de marges op geen.</span>
      </div>

      <div className="mx-auto max-w-[640px] [container-type:inline-size] print:max-w-none">
        <article
          data-poster
          className={`relative flex aspect-[210/297] flex-col overflow-hidden text-center [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:h-[297mm] print:w-[210mm] print:aspect-auto ${
            licht ? "bg-white text-neutral-900" : "bg-[radial-gradient(ellipse_at_80%_0%,#1f4d36_0%,#0f2219_45%,#07100c_100%)] text-white"
          }`}
        >
          {/* dartbord rechtsboven, loopt van de poster af */}
          <Dartbord pijl className={`pointer-events-none absolute drop-shadow-[0_2cqw_4cqw_rgba(0,0,0,0.55)] ${heelKrap ? "-right-[9cqw] -top-[12cqw] w-[44cqw]" : krap ? "-right-[10cqw] -top-[12cqw] w-[52cqw]" : "-right-[12cqw] -top-[11cqw] w-[58cqw]"}`} />

          {/* kop: organisatie */}
          <header className={`relative flex w-[54cqw] ${heelKrap ? "min-h-[31cqw] pt-[4.5cqw]" : krap ? "min-h-[37cqw] pt-[6cqw]" : "min-h-[42cqw] pt-[6cqw]"} flex-col items-start gap-[1.8cqw] px-[6cqw] text-left`}>
            {logo && (
              <span className="rounded-[2cqw] bg-white p-[1.6cqw] shadow-[0_1cqw_3cqw_rgba(0,0,0,0.3)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(logo)!} alt="" className={`${heelKrap ? "max-h-[10cqw]" : "max-h-[14cqw]"} max-w-[36cqw] object-contain`} />
              </span>
            )}
            {org && <p className={`text-[3.6cqw] font-semibold leading-tight ${licht ? "text-neutral-600" : "text-white/80"}`}>{org}</p>}
            <p className="rounded-full bg-[#d12a2f] px-[2.6cqw] py-[0.8cqw] text-[2.8cqw] font-bold uppercase tracking-[0.3cqw] text-white">{t.type === "koppels" ? "Koppeltoernooi" : "Darttoernooi"}</p>
          </header>

          {/* titel en gegevens */}
          <section className={`relative px-[6cqw] ${heelKrap ? "pt-[1.5cqw]" : "pt-[3cqw]"}`}>
            <h1 style={{ fontSize: `${titelMaat.toFixed(2)}cqw` }} className={`font-black uppercase leading-[1.02] tracking-tight break-words ${licht ? "" : "drop-shadow-[0_0.6cqw_1.2cqw_rgba(0,0,0,0.6)]"}`}>
              {t.naam}
            </h1>
            <div className={`flex flex-wrap justify-center font-semibold ${heelKrap ? "mt-[1.8cqw] gap-[1cqw] text-[2.5cqw]" : "mt-[2.6cqw] gap-[1.4cqw] text-[3.1cqw]"}`}>
              <span className={`rounded-full py-[0.9cqw] first-letter:uppercase ${heelKrap ? "px-[2.2cqw]" : "px-[3cqw]"} ${pil}`}>{datumLang(t.datum)}{tijd ? ` · ${tijd}` : ""}</span>
              {t.locatie && <span className={`rounded-full py-[0.9cqw] ${heelKrap ? "px-[2.2cqw]" : "px-[3cqw]"} ${pil}`}>{t.locatie}</span>}
            </div>
            {opmerking && (
              <p data-poster-opmerking className={`mx-auto max-w-[80cqw] whitespace-pre-line ${heelKrap ? "mt-[1.6cqw] text-[2.6cqw]" : "mt-[2.2cqw] text-[2.9cqw]"} font-medium leading-snug ${licht ? "text-neutral-700" : "text-white/85"}`}>
                {opmerking}
              </p>
            )}
          </section>

          {/* inschrijven met QR-code */}
          <section className={`relative mx-[6cqw] mt-auto flex items-center gap-[4cqw] rounded-[4cqw] bg-white p-[3.2cqw] ${heelKrap ? "mb-[3cqw]" : metSponsoren ? "mb-[4cqw]" : "mb-[6cqw]"} text-left text-neutral-900 shadow-[0_2cqw_6cqw_rgba(0,0,0,0.35)] ring-1 ring-black/10`}>
            <QrMetLogo svg={qr} logo={hoofd ?? overige[0] ?? null} className={`shrink-0 ${heelKrap ? "w-[21cqw]" : krap ? "w-[23cqw]" : metSponsoren ? "w-[26cqw]" : "w-[32cqw]"}`} />
            <div className="min-w-0">
              <p className="text-[2.6cqw] font-bold uppercase tracking-[0.25cqw] text-[#d12a2f]">Doe mee</p>
              <p className={`font-black leading-tight ${metSponsoren ? "text-[4.8cqw]" : "text-[5.6cqw]"}`}>Scan en schrijf je in!</p>
              {(t.inschrijving_sluit_op || t.inschrijfgeld_centen > 0) && (
                <p className="mt-[1cqw] whitespace-pre-line text-[2.7cqw]">
                  {[t.inschrijving_sluit_op && `Voorinschrijving tot ${tijdstipKort(t.inschrijving_sluit_op)}`, t.inschrijfgeld_centen > 0 && `Inschrijfgeld ${inschrijfgeldTekst(t, true)}`]
                    .filter(Boolean).join("\n")}
                </p>
              )}
              <p className="mt-[1.2cqw] break-all text-[2.6cqw] font-semibold text-neutral-700">{zonderProtocol(url)}</p>
              {t.opgeven_telefoon && (
                <div className="mt-[1.4cqw] flex items-center gap-[1.4cqw] border-t border-neutral-200 pt-[1.2cqw]" data-poster-telefoon>
                  <svg viewBox="0 0 24 24" className="w-[3.6cqw] shrink-0 text-[#138a4b]" aria-hidden>
                    <path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.6a1 1 0 0 1-.25 1z" />
                  </svg>
                  <p className="text-[2.6cqw] leading-snug">
                    Of geef je op bij {t.opgeven_naam}: <b className="whitespace-nowrap text-[3.1cqw]">{mobielTekst(t.opgeven_telefoon)}</b>
                    <span className="whitespace-nowrap text-neutral-500"> (app of bel)</span>
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* sponsoren */}
          {metSponsoren && (
            <footer className="relative bg-white px-[5cqw] pb-[3.5cqw] pt-[2.6cqw] text-neutral-900" data-poster-sponsoren>
              <div className="absolute inset-x-0 top-0 h-[1cqw] bg-[repeating-linear-gradient(90deg,#d12a2f_0_5cqw,#138a4b_5cqw_10cqw)]" />
              <p className="mt-[0.6cqw] text-[2.2cqw] font-bold uppercase tracking-[0.3cqw] text-neutral-500">Met dank aan onze sponsoren</p>
              {hoofd && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl(hoofd.logo_pad)!} alt={hoofd.naam} className={`mx-auto mt-[1.6cqw] ${veelSponsoren || heelKrap ? "max-h-[9cqw]" : "max-h-[11cqw]"} max-w-[40cqw] object-contain`} />
              )}
              {overige.length > 0 && (
                <div className="mt-[2cqw] grid items-center gap-x-[3cqw] gap-y-[1.6cqw]" style={{ gridTemplateColumns: `repeat(${Math.min(overige.length, 6)}, minmax(0, 1fr))` }}>
                  {overige.map((s) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={s.logo_pad} src={logoUrl(s.logo_pad)!} alt={s.naam}
                      className={`mx-auto max-w-full object-contain ${overige.length > 6 || heelKrap ? "max-h-[5cqw]" : "max-h-[7cqw]"}`} />
                  ))}
                </div>
              )}
            </footer>
          )}
        </article>
      </div>
    </>
  );
}
