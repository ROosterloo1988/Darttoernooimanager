import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { maakServerClient } from "@/lib/supabase/server";
import { namen, toernooiStatistieken } from "@/lib/statistieken";
import { GEEN_STATISTIEKEN, RanglijstKaart, StatTabel, type StatRij } from "@/components/statistieken";
import { koResolve, normaliseer, type Stand } from "@dart/logica";
import { ranglijst, totaal, type Ranglijst } from "@dart/logica/statistieken";

export const metadata = { title: "Statistieken" };

const LIJSTEN: Ranglijst[] = ["gemiddelde", "first9", "n180", "hoogsteFinish", "checkoutPct", "kortsteLeg"];

/** Statistieken van een toernooi (v2 fase 7): ranglijsten, totalen per speler/team en per wedstrijd. */
export default async function StatistiekenPagina({ params }: PageProps<"/toernooien/[id]/statistieken">) {
  await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const supabase = await maakServerClient();
  const { data: standRij } = await supabase.from("toernooi_stand").select("stand").eq("toernooi_id", id).maybeSingle<{ stand: Stand }>();
  const stand = standRij?.stand ?? null;
  const { gespeeld, regels } = await toernooiStatistieken(supabase, id, stand);
  const n = await namen(supabase, stand, regels);
  const koppels = regels.some((r) => r.persoon == null);

  // knock-outwedstrijden met een winnaar die niet op een tablet bevestigd zijn: handmatig gespeeld
  const st = stand ? normaliseer(stand) : null;
  const opTablet = new Set(gespeeld.map((g) => g.sleutel));
  const handmatig = st?.ko ? koResolve(st).list.filter((d) => d.winner && !d.bye && !opTablet.has(d.id)).length : 0;

  // spelers op gemiddelde (wie geen darts gooide, valt weg)
  const spelers: StatRij[] = ranglijst(regels, "gemiddelde")
    .map((x) => ({ id: x.id, naam: n.persoon(x.id), href: `/spelers/${x.id}`, totaal: x.totaal }));
  const teams: StatRij[] = koppels
    ? ranglijst(regels, "gemiddelde", "teams").map((x) => ({ id: x.id, naam: n.deelnemer(x.id), totaal: x.totaal }))
    : [];

  return (
    <div className="space-y-6" data-statistieken>
      {gespeeld.length === 0 ? (
        <section className="kaart" data-geen-statistieken>
          <h2 className="text-lg font-bold">Nog geen statistieken</h2>
          <p className="text-gedempt">
            Statistieken komen van wedstrijden die op een tablet gescoord en bevestigd zijn. Wedstrijden die
            handmatig gespeeld worden (eindstand of winnaar aantikken) hebben geen statistieken.
          </p>
        </section>
      ) : (
        <>
          <p className="text-gedempt">
            {gespeeld.length} wedstrijd{gespeeld.length === 1 ? "" : "en"} op een tablet gescoord en bevestigd.
            {handmatig > 0 && <> {handmatig} wedstrijd{handmatig === 1 ? "" : "en"} handmatig gespeeld: {GEEN_STATISTIEKEN}.</>}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* bij koppels is de kortste leg er alleen per team (hieronder) */}
            {LIJSTEN.filter((op) => !(koppels && op === "kortsteLeg")).map((op) => (
              <RanglijstKaart key={op} op={op} lijst={ranglijst(regels, op)} naam={n.persoon} href={(x) => `/spelers/${x}`} />
            ))}
          </div>
          {koppels && <h2 className="text-lg font-bold">Teams</h2>}
          {koppels && (
            <div className="grid gap-4 sm:grid-cols-2" data-teams>
              <RanglijstKaart op="gemiddelde" lijst={ranglijst(regels, "gemiddelde", "teams")} naam={n.deelnemer} />
              <RanglijstKaart op="kortsteLeg" lijst={ranglijst(regels, "kortsteLeg", "teams")} naam={n.deelnemer} />
            </div>
          )}
          <section className="kaart p-0 md:p-0" data-spelers-tabel>
            <h2 className="px-4 pt-4 text-lg font-bold">Spelers</h2>
            <StatTabel rijen={spelers} kortsteLeg={!koppels} />
          </section>
          {koppels && (
            <section className="kaart p-0 md:p-0" data-teams-tabel>
              <h2 className="px-4 pt-4 text-lg font-bold">Teams</h2>
              <StatTabel rijen={teams} label="Team" />
            </section>
          )}
          <section className="kaart" data-wedstrijden>
            <h2 className="mb-2 text-lg font-bold">Per wedstrijd</h2>
            <ul className="divide-y divide-rand">
              {[...gespeeld].reverse().map((g) => {
                const eigen = regels.filter((r) => r.wedstrijd_id === g.id);
                const rijen: StatRij[] = [g.a, g.b].flatMap((d) => {
                  const team = eigen.find((r) => r.deelnemer === d && r.persoon == null);
                  const leden = eigen.filter((r) => r.deelnemer === d && r.persoon != null);
                  return [
                    ...(team ? [{ id: d, naam: n.deelnemer(d), totaal: totaal([team], 1) }] : []),
                    ...leden.map((r) => ({ id: d + r.persoon, naam: (team ? "· " : "") + n.persoon(r.persoon!), href: `/spelers/${r.persoon}`, totaal: totaal([r], 1) })),
                  ];
                });
                return (
                  <li key={g.id} data-wedstrijd={g.label}>
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 py-2">
                        <span className="text-sm text-gedempt">{g.label}{g.bord ? ` · bord ${g.bord}` : ""}</span>
                        <span>
                          <b>{n.deelnemer(g.winnaar ?? g.a)}</b> wint <b>{g.uitslag}</b> van {n.deelnemer(g.winnaar === g.a ? g.b : g.a)}
                        </span>
                      </summary>
                      {rijen.length ? <StatTabel rijen={rijen} wedstrijden={false} /> : <p className="pb-2 text-sm text-gedempt">Geen beurten.</p>}
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
