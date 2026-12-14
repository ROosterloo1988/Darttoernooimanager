import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { Meldingen } from "@/components/meldingen";
import { KopieerKnop } from "@/components/kopieer-knop";
import { BevestigKnop } from "@/components/bevestig-knop";
import { siteUrl } from "@/lib/veilig";
import { qrSvg } from "@/lib/qr";
import { schermInstellingenOpslaan, schermlinkVernieuwen } from "@/lib/acties/scherm";

export const metadata = { title: "Publieksscherm" };

const VASTE = [
  { q: "wr", label: "Alleen winnaarsronde" },
  { q: "vr", label: "Alleen verliezersronde" },
  { q: "nu", label: "Alleen nu en straks" },
];

export default async function SchermBeheer({ params, searchParams }: PageProps<"/toernooien/[id]/scherm">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const sp = await searchParams;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const eigenaar = t.eigenaar_id === p.id;
  const inst = t.scherm ?? { wisseltijd: 20, nu_en_straks: true };
  const url = `${siteUrl()}/scherm/${t.schermcode}`;
  const qr = await qrSvg(url);

  return (
    <>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <section className="kaart">
          <h2 className="mb-1 text-xl font-bold">Voorbeeld</h2>
          <p className="mb-3 text-sm text-gedempt">Zo ziet het publieksscherm er nu uit. Het wisselt vanzelf tussen de pagina&apos;s en volgt de wedstrijdtafel live.</p>
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border-2 border-rand bg-black">
            <iframe src={`/scherm/${t.schermcode}?voorbeeld=1`} title="Voorbeeld publieksscherm" className="absolute inset-0 h-full w-full" data-voorbeeld-scherm />
          </div>
        </section>

        <div className="space-y-5">
          <section className="kaart">
            <h2 className="mb-1 text-xl font-bold">Schermlink</h2>
            <p className="mb-3 text-sm text-gedempt">Open deze link op de tv of beamer in de zaal (geen login nodig). Deel hem alleen met wie het scherm bedient.</p>
            <p className="mb-3 break-all rounded-lg bg-[#0b1117] p-2 font-mono text-xs" data-schermlink>{url}</p>
            <div className="flex flex-wrap gap-2">
              <a className="knop-primair" href={url} target="_blank" rel="noopener">Scherm openen</a>
              <KopieerKnop tekst={url} label="Link kopiëren" />
            </div>
            <div className="mt-4 flex items-center gap-3">
              <div className="w-28 shrink-0 rounded bg-white p-1" dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="text-sm text-gedempt">Scan met de tablet of telefoon die aan de tv hangt.</p>
            </div>
            <details className="mt-4">
              <summary className="cursor-pointer font-semibold">Tweede scherm met één vaste pagina</summary>
              <ul className="mt-2 space-y-2">
                {VASTE.map((v) => (
                  <li key={v.q} className="flex flex-wrap items-center gap-2">
                    <a className="link" href={`${url}?pagina=${v.q}`} target="_blank" rel="noopener">{v.label}</a>
                    <KopieerKnop tekst={`${url}?pagina=${v.q}`} label="Kopiëren" />
                  </li>
                ))}
              </ul>
            </details>
            {eigenaar && (
              <form action={schermlinkVernieuwen.bind(null, id)} className="mt-4">
                <BevestigKnop vraag="Nieuwe schermlink maken? De huidige link werkt daarna niet meer; open de nieuwe link op het scherm." className="knop-klein">
                  Nieuwe link maken
                </BevestigKnop>
              </form>
            )}
          </section>

          <section className="kaart">
            <h2 className="mb-3 text-xl font-bold">Instellingen</h2>
            {eigenaar ? (
              <form action={schermInstellingenOpslaan.bind(null, id)} className="space-y-4">
                <div>
                  <label className="label" htmlFor="wisseltijd">Wisseltijd (seconden)</label>
                  <input id="wisseltijd" name="wisseltijd" type="number" min={5} max={300} step={1} defaultValue={inst.wisseltijd} className="invoer" required />
                  <p className="mt-1 text-sm text-gedempt">Hoe lang elke pagina blijft staan voordat het scherm wisselt (winnaarsronde, verliezersronde, …). De winnaars aan het eind blijven twee keer zo lang staan.</p>
                </div>
                <label className="flex items-start gap-3">
                  <input type="checkbox" name="nu_en_straks" defaultChecked={inst.nu_en_straks} className="mt-1 h-6 w-6" />
                  <span><b>Pagina &quot;Nu en straks&quot;</b><br /><span className="text-sm text-gedempt">Tijdens de knock-out: per bord de wedstrijd die nu bezig is (met teller) en wie straks aan de beurt is.</span></span>
                </label>
                <button className="knop-primair">Opslaan</button>
              </form>
            ) : (
              <p className="text-gedempt">Wisseltijd {inst.wisseltijd} seconden · Nu en straks {inst.nu_en_straks ? "aan" : "uit"}. Alleen de organisator kan dit wijzigen.</p>
            )}
          </section>

          <section className="kaart text-sm text-gedempt">
            <h2 className="mb-2 text-base font-bold text-tekst">Wat staat er op het scherm?</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Vóór de start: welkom, datum en het aantal aanwezige spelers.</li>
              <li>Poulefase: alle poules met bordnummer, en welke poules klaar zijn.</li>
              <li>Knock-out: wisselt tussen winnaarsronde en verliezersronde. Wedstrijden die nu bezig zijn (met bord en teller), wie als volgende aan de beurt is en de winnaars.</li>
              <li>Grote schema&apos;s (vanaf 64 spelers) worden per helft getoond.</li>
              <li>Aan het eind: de winnaars van beide rondes groot in beeld.</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
