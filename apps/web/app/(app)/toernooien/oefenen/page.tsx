import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { oefentoernooiMaken } from "@/lib/acties/toernooien";
import { Meldingen } from "@/components/meldingen";
import { OEFEN_AANTALLEN } from "@/lib/toernooi";

export const metadata = { title: "Oefentoernooi" };

/** v2 fase 10: generale repetitie. Een oefentoernooi met verzonnen, al ingecheckte spelers, om met echte tablets te oefenen. */
export default async function Oefenen({ searchParams }: PageProps<"/toernooien/oefenen">) {
  await vereisProfiel();
  const sp = await searchParams;
  return (
    <>
      <p className="mb-2"><Link className="link" href="/dashboard">← Toernooien</Link></p>
      <h1 className="mb-2 text-2xl font-bold">Oefentoernooi (generale repetitie)</h1>
      <p className="mb-5 max-w-3xl text-gedempt">
        Oefen een toernooi met tablets voordat het echt is. Je krijgt een toernooi met de modus <b>Tablet per bord</b> en
        verzonnen spelers (&ldquo;Oefenspeler 1&rdquo;, …) die al zijn ingecheckt. Het oefentoernooi komt niet in de historie.
        Verwijder je het, dan gaan de oefenspelers ook weg.
      </p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <form action={oefentoernooiMaken} className="kaart space-y-4" data-oefenformulier>
          <fieldset>
            <legend className="label">Soort</legend>
            <div className="flex gap-4">
              <label className="flex items-center gap-2"><input type="radio" name="type" value="enkel" defaultChecked /> Enkel</label>
              <label className="flex items-center gap-2"><input type="radio" name="type" value="koppels" /> Koppels</label>
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor="aantal">Aantal deelnemers</label>
            <select className="invoer" id="aantal" name="aantal" defaultValue={16}>
              {OEFEN_AANTALLEN.map((n) => <option key={n} value={n}>{n} (spelers of koppels)</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="borden">Aantal borden</label>
            <input className="invoer" id="borden" name="borden" type="number" min={1} max={16} defaultValue={4} />
            <p className="mt-1 text-sm text-gedempt">Neem het aantal borden van het echte toernooi, en koppel elke tablet die je gaat gebruiken.</p>
          </div>
          <button className="knop-primair w-full">Oefentoernooi maken</button>
        </form>
        <section className="kaart" data-oefenstappen>
          <h2 className="mb-2 text-lg font-bold">Zo oefen je</h2>
          <ol className="list-decimal space-y-2 pl-5">
            <li><b>Borden</b>: koppel bij elk bord een tablet (QR-code of code van 6 cijfers). Kijk of elk bord &ldquo;Online&rdquo; is.</li>
            <li><b>Publieksscherm</b>: open de schermlink op de tv en zet <b>Live meekijken</b> aan. Scan de QR-code met je telefoon.</li>
            <li><b>Wedstrijdtafel</b>: <i>Inschrijving sluiten → poule-indeling</i>, dan <i>Indeling vastzetten en starten</i>. Elke tablet toont nu zijn poule.</li>
            <li>Speel op elke tablet een paar wedstrijden. Snel: 180, 180 en 141 uit (T20 T17 D15).</li>
            <li>Oefen storingen (zie het draaiboek): wifi van één tablet uit en weer aan, een bord op Handmatig en terug, en <i>Ongedaan</i> aan de tafel.</li>
            <li>Maak het knock-outschema en speel door tot de finale. Rond af aan de wedstrijdtafel.</li>
            <li>Klaar? Verwijder het oefentoernooi (Overzicht, onderaan). Ontkoppel de tablets niet apart: dat gebeurt dan vanzelf.</li>
          </ol>
          <p className="mt-4"><Link className="link" href="/draaiboek">Draaiboek en controlelijst voor de echte dag →</Link></p>
        </section>
      </div>
    </>
  );
}
