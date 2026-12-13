import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { qrSvg } from "@/lib/qr";
import { siteUrl } from "@/lib/veilig";
import { datumLang, tijdstipKort } from "@/lib/tijd";
import { euro } from "@/lib/toernooi";
import { PrintKnop } from "@/components/print-knop";

export const metadata = { title: "Poster" };

export default async function Poster({ params }: PageProps<"/toernooien/[id]/poster">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const url = `${siteUrl()}/inschrijven/${t.publieke_slug}`;
  const qr = await qrSvg(url);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <PrintKnop label="Poster afdrukken" />
        <span className="text-gedempt">A4, staand. Hang hem op in de zaal of deel hem als foto.</span>
      </div>
      <article className="mx-auto flex aspect-[210/297] max-w-[640px] flex-col items-center justify-between bg-white p-10 text-center text-black print:max-w-none print:p-0 print:aspect-auto print:min-h-[260mm]">
        <div>
          {(p.organisatie_naam || p.naam) && <p className="text-xl font-semibold text-neutral-600">{p.organisatie_naam || p.naam}</p>}
          <h1 className="mt-2 text-5xl font-black leading-tight">{t.naam}</h1>
          <p className="mt-4 text-2xl first-letter:uppercase">{datumLang(t.datum)}{t.starttijd ? `, ${t.starttijd.slice(0, 5)} uur` : ""}</p>
          {t.locatie && <p className="text-2xl">{t.locatie}</p>}
          {t.inschrijfgeld_centen > 0 && <p className="mt-2 text-xl">Inschrijfgeld {euro(t.inschrijfgeld_centen)}</p>}
        </div>
        <div className="w-3/5" dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <p className="text-3xl font-bold">Scan en schrijf je in!</p>
          {t.inschrijving_sluit_op && <p className="mt-1 text-lg">Voorinschrijving tot {tijdstipKort(t.inschrijving_sluit_op)}</p>}
          <p className="mt-3 break-all text-sm text-neutral-600">{url}</p>
        </div>
      </article>
    </>
  );
}
