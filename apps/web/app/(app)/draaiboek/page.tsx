import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { PrintKnop } from "@/components/print-knop";

export const metadata = { title: "Draaiboek toernooi met tablets" };

/*
 * v2 fase 10: draaiboek en controlelijst voor een toernooi met tablets. Eén pagina om af te drukken.
 * De afvinkvakjes zijn voor op papier (of op het scherm); ze worden niet opgeslagen.
 */

type Punt = string | [string, string];   // tekst, of [tekst, toelichting]
const Lijst = ({ id, punten }: { id: string; punten: Punt[] }) => (
  <ul className="space-y-1.5 print:space-y-0.5" data-lijst={id}>
    {punten.map((p, i) => {
      const [tekst, uitleg] = Array.isArray(p) ? p : [p, null];
      return (
        <li key={i}>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1 size-4 shrink-0" />
            <span>{tekst}{uitleg && <span className="block text-sm text-gedempt print:text-[8pt] print:text-[#444]">{uitleg}</span>}</span>
          </label>
        </li>
      );
    })}
  </ul>
);

const Blok = ({ titel, wanneer, id, punten }: { titel: string; wanneer: string; id: string; punten: Punt[] }) => (
  <section className="kaart break-inside-avoid print:border-[#999] print:bg-white print:p-3" data-blok={id}>
    <h2 className="text-lg font-bold print:text-[11pt]">{titel}</h2>
    <p className="mb-3 text-sm print:mb-1.5 print:text-[8pt] text-gedempt print:text-[#444]">{wanneer}</p>
    <Lijst id={id} punten={punten} />
  </section>
);

const STORINGEN: [string, string][] = [
  ["Een tablet zegt \"Geen verbinding\"", "Gewoon doorspelen. De tablet bewaart alles en verstuurt het zodra er weer verbinding is. Ook herladen of de tablet herstarten mag: de wedstrijd staat er daarna weer."],
  ["De wifi valt in de hele zaal weg", "Tablets scoren door. Ook de wedstrijdtafel werkt door en verstuurt later. Uitslagen van de tablets komen binnen zodra de wifi terug is; je ziet per bord wat nog wacht (Borden)."],
  ["Een tablet is leeg of kapot", "Borden → bij dat bord Andere tablet: koppel de reservetablet. Wat de oude tablet al verstuurd had, staat er meteen op. Geen reserve? Zet het bord op Handmatig en speel met een briefje."],
  ["Een tablet hangt bij het verkeerde bord", "Borden → Verhangen naar… Hangt daar al een tablet, dan wisselen ze om."],
  ["Een speler tikt een verkeerde score in", "Op de tablet: ongedaan maken of de beurt corrigeren, vóór \"Uitslag bevestigen\"."],
  ["Een uitslag is verkeerd bevestigd", "Wedstrijdtafel → ↶ Ongedaan (de laatste stap). Een wedstrijd die op dat bord al loopt, blijft gewoon staan; de ongedane wedstrijd komt daarna terug om opnieuw te bevestigen."],
  ["De tafel voert zelf een uitslag in terwijl de tablet nog speelt", "De tafel wint. De tablet meldt dat de wedstrijdtafel de wedstrijd heeft afgehandeld en gaat door naar de volgende."],
  ["Een poule eindigt met een onbesliste gelijke stand", "Wedstrijdtafel → Eindstanden: tik de eindstand aan, zoals in de handmatige modus."],
  ["De server is helemaal niet te bereiken", "Speel verder op papier (tab Afdrukken → lege formulieren) of in de offline app met de laatste back-up. Later kun je de back-up weer importeren."],
];

export default async function Draaiboek() {
  await vereisProfiel();
  return (
    <div className="draaiboek print:text-[9pt] print:leading-snug">
      <p className="mb-2 print:hidden"><Link className="link" href="/dashboard">← Toernooien</Link></p>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold print:text-[15pt]">Draaiboek: toernooi met tablets</h1>
        <div className="flex-1" />
        <span className="print:hidden"><PrintKnop label="🖨 Afdrukken" /></span>
      </div>
      <p className="mb-5 max-w-3xl text-gedempt print:mb-2 print:text-[#444]">
        Controlelijst voor de dag zelf. Oefen het eerst met een{" "}
        <Link className="link" href="/toernooien/oefenen">oefentoernooi</Link>: met echte tablets, op de locatie als dat kan.
      </p>

      <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2 print:gap-2">
        <Blok id="vooraf" titel="1. Vooraf" wanneer="Een week tot een dag van tevoren" punten={[
          ["Generale repetitie gedaan", "Oefentoernooi met dezelfde tablets en hetzelfde aantal borden, inclusief een storing (zie onder)."],
          ["Toernooi staat op Tablet per bord", "Toernooi bewerken: modus, aantal borden, en bij Speelformat de best of per fase en per knock-outronde."],
          ["Per bord een tablet, plus één reserve", "Opgeladen, met laders, verlengsnoeren en een houder per bord (staand)."],
          ["Op elke tablet de bordtablet-app", "Open de site op /bord en kies Toevoegen aan beginscherm. Het scherm blijft vanzelf aan; een nieuwe wedstrijd geeft een trilsignaal."],
          ["Wifi op de locatie getest", "Bij elk bord en bij de wedstrijdtafel. Eén netwerk voor alles. Wegvallen is niet erg, maar het scheelt."],
          ["Terugval op papier", "Tab Afdrukken → Lege formulieren: een paar wedstrijdbriefjes en een knock-outschema per bord meenemen."],
        ]} />
        <Blok id="opbouw" titel="2. Opbouw" wanneer="Op de dag, een uur voor de start" punten={[
          ["Tablets bij de borden, aan de lader", "Staand in de houder, scherm naar de spelers en de teller."],
          ["Elke tablet gekoppeld", "Borden → Tablet koppelen: scan de QR-code of typ de 6 cijfers op /bord. Een code is 10 minuten geldig."],
          ["Elk bord staat op \"Online\"", "Borden: per bord de tablet, Online, en wat er op het bord staat. Geef tablets een naam (bijv. \"Tablet 3\")."],
          ["Publieksscherm op de tv", "Open de schermlink (tab Publieksscherm). Controleer dat het scherm meeschaalt."],
          ["Live meekijken aan", "Publieksscherm → Live meekijken. Hang de QR-code op, of laat de pagina \"Live borden\" op de tv meelopen."],
          ["Wedstrijdtafel open op de laptop", "Bij voorkeur aan de stroom en aan de wifi; de tafel werkt ook even zonder."],
          ["Inchecken", "Tab Inchecken: iedereen die er is aantikken. Wie niet is ingecheckt, doet niet mee."],
        ]} />
        <Blok id="start" titel="3. Start" wanneer="Als iedereen is ingecheckt" punten={[
          ["Inschrijving sluiten → poule-indeling", "Wedstrijdtafel. Kies een indeling en zet de borden."],
          ["Indeling vastzetten en starten", "Elke tablet toont nu de poule(s) van zijn bord en de eerste wedstrijd."],
          ["Elk bord heeft een wedstrijd", "Borden: bij elk bord staat \"Nu:\" met de wedstrijd. Zo niet: is de tablet gekoppeld en staat het bord op Tablet?"],
          ["Back-up na de poules", "Wedstrijdtafel → Beheer → ⬇ Back-up exporteren (JSON). Herhaal dat na de knock-out."],
        ]} />
        <Blok id="afsluiten" titel="4. Afsluiten" wanneer="Na de finale" punten={[
          ["Toernooi afronden", "Wedstrijdtafel → Toernooi afronden. Dan staan de resultaten bij de spelers en in de historie."],
          ["Back-up exporteren", "Wedstrijdtafel → Beheer → ⬇ Back-up exporteren (JSON)."],
          ["Live meekijken uit (als je wilt)", "Publieksscherm → Live meekijken. De statistieken blijven bij het toernooi."],
          ["Tablets ontkoppelen en opladen", "Borden → Ontkoppelen. Een tablet hoort bij één toernooi; volgende keer koppel je opnieuw."],
        ]} />
      </div>

      <section className="kaart mt-4 print:mt-2 print:border-[#999] print:bg-white print:p-3" data-blok="storingen">
        <h2 className="text-lg font-bold print:text-[11pt]">5. Tijdens het toernooi: als er iets misgaat</h2>
        <p className="mb-3 text-sm text-gedempt print:mb-1.5 print:text-[8pt] print:text-[#444]">Oefen er minstens drie tijdens de generale repetitie. Vink af wat je geoefend hebt.</p>
        <table className="w-full text-left text-sm md:text-base print:text-[8.5pt]" data-storingen>
          <thead><tr className="border-b border-rand"><th className="w-8 py-1"></th><th className="py-1 pr-3">Wat er gebeurt</th><th className="py-1">Wat je doet</th></tr></thead>
          <tbody>
            {STORINGEN.map(([wat, doe]) => (
              <tr key={wat} className="break-inside-avoid border-b border-rand align-top">
                <td className="py-2 print:py-1"><input type="checkbox" className="size-4" aria-label={"Geoefend: " + wat} /></td>
                <td className="py-2 pr-3 font-semibold print:py-1">{wat}</td>
                <td className="py-2 print:py-1">{doe}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
