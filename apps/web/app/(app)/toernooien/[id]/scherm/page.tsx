import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { Meldingen } from "@/components/meldingen";
import { KopieerKnop } from "@/components/kopieer-knop";
import { BevestigKnop } from "@/components/bevestig-knop";
import { liveLink, schermLink, zonderProtocol } from "@/lib/links";
import { qrSponsorLogo, qrSvg } from "@/lib/qr";
import { QrMetLogo } from "@/components/qr-met-logo";
import { liveZetten, schermInstellingenOpslaan, schermlinkVernieuwen } from "@/lib/acties/scherm";
import { maakServerClient } from "@/lib/supabase/server";
import { logoUrl } from "@/lib/logo";
import { THEMAS, schermInstellingen } from "@dart/logica/scherm";
import Link from "next/link";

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
  const inst = schermInstellingen(t.scherm);
  const supabase = await maakServerClient();
  const [{ data: bib }, { data: keuze }] = await Promise.all([
    eigenaar ? supabase.from("sponsoren").select("id, naam, logo_pad").eq("eigenaar_id", p.id).order("naam") : Promise.resolve({ data: [] as { id: string; naam: string; logo_pad: string }[] }),
    supabase.from("toernooi_sponsoren").select("sponsor_id, hoofdsponsor, sponsoren(id, naam, logo_pad)").eq("toernooi_id", id).order("volgorde"),
  ]);
  const gekozenLijst = (keuze ?? []) as unknown as { sponsor_id: string; hoofdsponsor: boolean; sponsoren: { id: string; naam: string; logo_pad: string } | null }[];
  // medewerkers zien de bibliotheek niet; zij zien alleen de gekozen sponsoren
  const bibliotheek = eigenaar ? (bib ?? []) : gekozenLijst.flatMap((k) => (k.sponsoren ? [k.sponsoren] : []));
  const gekozen = new Set(gekozenLijst.map((k) => k.sponsor_id));
  const hoofd = gekozenLijst.find((k) => k.hoofdsponsor)?.sponsor_id ?? null;
  // korte link (/s/<code>) om te delen of op de tv te typen; die stuurt door naar het scherm
  const url = schermLink(t);
  const qr = await qrSvg(url, true);
  const qrLogo = await qrSponsorLogo(supabase, id);
  const live = t.live_openbaar && t.livecode ? liveLink({ livecode: t.livecode }) : null;
  const liveQr = live ? await qrSvg(live, true) : null;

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
          <p className="mt-2 text-sm text-gedempt">Wil je een bepaalde pagina bekijken? Open het scherm in een nieuw venster.</p>
        </section>

        <section className="kaart lg:col-start-1" data-schermindeling>
          <h2 className="mb-1 text-xl font-bold">Schermindeling</h2>
          {!eigenaar && <p className="mb-3 text-let-op">Alleen de organisator kan de schermindeling wijzigen.</p>}
          <form action={schermInstellingenOpslaan.bind(null, id)}>
            <fieldset disabled={!eigenaar} className="space-y-6">
              <div>
                <h3 className="mb-2 font-bold">Pagina&apos;s</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="wisseltijd">Wisseltijd (seconden)</label>
                    <input id="wisseltijd" name="wisseltijd" type="number" min={5} max={300} step={1} defaultValue={inst.wisseltijd} className="invoer" required />
                    <p className="mt-1 text-sm text-gedempt">Hoe lang elke pagina blijft staan (winnaarsronde, verliezersronde, …). De winnaars aan het eind staan twee keer zo lang.</p>
                  </div>
                  <label className="flex items-start gap-3 sm:pt-7">
                    <input type="checkbox" name="nu_en_straks" defaultChecked={inst.nu_en_straks} className="mt-1 h-6 w-6 shrink-0" />
                    <span><b>Pagina &quot;Nu en straks&quot;</b><br /><span className="text-sm text-gedempt">Tijdens de knock-out: per bord de wedstrijd die nu bezig is (met teller) en wie straks aan de beurt is.</span></span>
                  </label>
                  <label className="flex items-start gap-3 sm:col-start-2">
                    <input type="checkbox" name="live_borden" defaultChecked={inst.live_borden} className="mt-1 h-6 w-6 shrink-0" />
                    <span><b>Pagina &quot;Live borden&quot;</b><br /><span className="text-sm text-gedempt">Bij scoren op de tablet: per bord de stand, wie gooit en de laatste beurt. Staat live meekijken aan, dan ook de QR-code naar de livepagina.</span></span>
                  </label>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" name="flightboard_logo" defaultChecked={inst.flightboard_logo} className="mt-1 h-6 w-6 shrink-0" />
                    <span><b>Flightboard-logo</b><br /><span className="text-sm text-gedempt">Klein logo rechtsboven in beeld.</span></span>
                  </label>
                </div>
              </div>

              <div>
                <h3 className="mb-1 font-bold">Sponsoren bij dit toernooi</h3>
                {bibliotheek.length === 0 ? (
                  <p className="text-gedempt">Je hebt nog geen sponsoren. Voeg ze toe bij <Link className="link" href="/sponsoren">Sponsoren</Link>.</p>
                ) : (
                  <>
                    <p className="mb-2 text-sm text-gedempt">Vink aan wie in beeld komt. De hoofdsponsor staat altijd naast de toernooinaam. <Link className="link" href="/sponsoren">Sponsoren beheren</Link></p>
                    <ul className="grid gap-2 sm:grid-cols-2" data-sponsorkeuze>
                      {bibliotheek.map((sp) => (
                        <li key={sp.id} className="flex items-center gap-3 rounded-xl border-2 border-rand p-2">
                          <input type="checkbox" name="sponsor" value={sp.id} defaultChecked={gekozen.has(sp.id)} className="h-6 w-6 shrink-0" aria-label={`${sp.naam} tonen`} />
                          <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-[#0b1117] p-1">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={logoUrl(sp.logo_pad)!} alt="" className="max-h-full max-w-full object-contain" />
                          </span>
                          <span className="min-w-0 flex-1 leading-tight font-semibold break-words">{sp.naam}</span>
                          <label className="flex items-center gap-1 text-sm text-gedempt">
                            <input type="radio" name="hoofdsponsor" value={sp.id} defaultChecked={hoofd === sp.id} className="h-5 w-5" />
                            hoofd
                          </label>
                        </li>
                      ))}
                    </ul>
                    <label className="mt-2 flex items-center gap-2 text-sm">
                      <input type="radio" name="hoofdsponsor" value="" defaultChecked={!hoofd} className="h-5 w-5" /> Geen hoofdsponsor
                    </label>
                  </>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" name="sponsorbalk" defaultChecked={inst.sponsorbalk} className="mt-1 h-6 w-6 shrink-0" />
                    <span><b>Sponsorbalk onderin</b><br /><span className="text-sm text-gedempt">Altijd zichtbaar onder in beeld.</span></span>
                  </label>
                  <div className="pl-9">
                    <label className="label" htmlFor="sponsorbalk_stijl">Logo&apos;s in de balk</label>
                    <select id="sponsorbalk_stijl" name="sponsorbalk_stijl" defaultValue={inst.sponsorbalk_stijl} className="invoer">
                      <option value="wisselen">wisselen (een paar tegelijk)</option>
                      <option value="schuiven">schuiven (doorlopende band)</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" name="sponsorscherm" defaultChecked={inst.sponsorscherm} className="mt-1 h-6 w-6 shrink-0" />
                    <span><b>Sponsorscherm tussendoor</b><br /><span className="text-sm text-gedempt">Alle sponsoren groot in beeld, tussen de pagina&apos;s door.</span></span>
                  </label>
                  <div className="grid grid-cols-2 gap-2 pl-9">
                    <div>
                      <label className="label" htmlFor="sponsorscherm_elke">Elke … wissels</label>
                      <input id="sponsorscherm_elke" name="sponsorscherm_elke" type="number" min={1} max={10} defaultValue={inst.sponsorscherm_elke} className="invoer" required />
                    </div>
                    <div>
                      <label className="label" htmlFor="sponsorscherm_duur">Duur (seconden)</label>
                      <input id="sponsorscherm_duur" name="sponsorscherm_duur" type="number" min={3} max={120} defaultValue={inst.sponsorscherm_duur} className="invoer" required />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-bold">Kleuren</h3>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Thema">
                  {THEMAS.map((th) => (
                    <label key={th.id} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-rand px-3 py-2 has-checked:border-accent">
                      <input type="radio" name="thema" value={th.id} defaultChecked={inst.thema === th.id} className="h-5 w-5" />
                      <span className="h-6 w-6 rounded-md border border-rand" style={{ background: th.kleur }} aria-hidden />
                      {th.naam}
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <input id="accent" name="accent" type="color" defaultValue={inst.accent} className="h-12 w-16 cursor-pointer rounded-lg border-2 border-rand bg-transparent" />
                  <label htmlFor="accent"><b>Kleur van de toernooinaam</b><br /><span className="text-sm text-gedempt">Bijvoorbeeld de clubkleur.</span></label>
                </div>
              </div>

              {eigenaar && <button className="knop-primair">Schermindeling opslaan</button>}
            </fieldset>
          </form>
        </section>

        <div className="space-y-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <section className="kaart">
            <h2 className="mb-1 text-xl font-bold">Schermlink</h2>
            <p className="mb-3 text-sm text-gedempt">Open deze link op de tv of beamer in de zaal (geen login nodig). Deel hem alleen met wie het scherm bedient.</p>
            <p className="mb-3 break-all rounded-lg bg-[#0b1117] p-2 font-mono text-xs" data-schermlink>{url}</p>
            <div className="flex flex-wrap gap-2">
              <a className="knop-primair" href={url} target="_blank" rel="noopener">Scherm openen</a>
              <KopieerKnop tekst={url} label="Link kopiëren" />
            </div>
            <div className="mt-4 flex items-center gap-3">
              <QrMetLogo svg={qr} logo={qrLogo} className="w-28 shrink-0 rounded bg-white p-1" />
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

          <section className="kaart" data-live-beheer={live ? "aan" : "uit"}>
            <h2 className="mb-1 text-xl font-bold">Live meekijken</h2>
            <p className="mb-3 text-sm text-gedempt">
              Een openbare pagina voor telefoons (geen login): de stand per bord, de poules, het schema en de statistieken.
              Het meeste is te zien bij scoren op de tablet.
            </p>
            {live ? (
              <>
                <p className="mb-3 break-all rounded-lg bg-[#0b1117] p-2 font-mono text-xs" data-livelink>{live}</p>
                <div className="flex flex-wrap gap-2">
                  <a className="knop-primair" href={live} target="_blank" rel="noopener">Livepagina openen</a>
                  <KopieerKnop tekst={live} label="Link kopiëren" />
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <QrMetLogo svg={liveQr!} logo={qrLogo} className="w-28 shrink-0 rounded bg-white p-1" />
                  <p className="text-sm text-gedempt">Scan om mee te kijken, of typ <b className="text-tekst">{zonderProtocol(live)}</b>. Staat ook op het publieksscherm bij &quot;Live borden&quot;.</p>
                </div>
                {eigenaar && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <form action={liveZetten.bind(null, id, "uit")}><button className="knop-klein">Live meekijken uitzetten</button></form>
                    <form action={liveZetten.bind(null, id, "nieuw")}>
                      <BevestigKnop vraag="Nieuwe livelink maken? De huidige link en QR-code werken daarna niet meer." className="knop-klein">Nieuwe link maken</BevestigKnop>
                    </form>
                  </div>
                )}
              </>
            ) : eigenaar ? (
              <form action={liveZetten.bind(null, id, "aan")}><button className="knop-primair">Live meekijken aanzetten</button></form>
            ) : (
              <p className="text-let-op">Live meekijken staat uit. Alleen de organisator kan het aanzetten.</p>
            )}
          </section>

          <section className="kaart text-sm text-gedempt">
            <h2 className="mb-2 text-base font-bold text-tekst">Wat staat er op het scherm?</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Vóór de start: welkom, datum en het aantal aanwezige spelers.</li>
              <li>Poulefase: alle poules met bordnummer, en welke poules klaar zijn.</li>
              <li>Knock-out: wisselt tussen winnaarsronde en verliezersronde. Wedstrijden die nu bezig zijn (met bord en teller), wie als volgende aan de beurt is en de winnaars.</li>
              <li>Grote schema&apos;s worden per helft of kwart getoond (hooguit 8 wedstrijden per kolom); rondes die helemaal gespeeld zijn vallen dan weg.</li>
              <li>Aan het eind: de winnaars van beide rondes groot in beeld.</li>
              <li>Organisatielogo (stel je in bij Account) en hoofdsponsor naast de toernooinaam; sponsorbalk en sponsorscherm zoals hiernaast ingesteld.</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
