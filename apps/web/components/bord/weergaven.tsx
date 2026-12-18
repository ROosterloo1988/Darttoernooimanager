"use client";
/* Wat de bordtablet toont, per toestand van het bord. Groot en goed leesbaar vanaf de oche. */
import { formatTekst, type BordDeelnemer, type BordWedstrijd } from "@dart/logica/bord";
import type { BordAntwoord } from "@/lib/bord/types";
import { Scoren, type Post } from "./scoren";
import { FlightboardIcoon } from "@/components/merk";

type Props = {
  data: BordAntwoord; nieuw: boolean; tellerKiezen: (wedstrijd: string, persoon: string | null) => Promise<void>;
  post: Post; ververs: () => void;
  /** Bericht dat blijft staan als het scoorscherm wisselt (bijv. "de tafel heeft deze wedstrijd afgehandeld"). */
  meld?: (tekst: string) => void;
};

export function BordInhoud({ data, nieuw, tellerKiezen, post, ververs, meld }: Props) {
  const w = data.weergave;
  if (data.toernooi.status === "afgerond" || w.soort === "klaar") {
    return <Midden titel="Het toernooi is afgelopen" tekst="Bedankt voor het spelen! Deze tablet kan uit." />;
  }
  if (w.soort === "geen-bord") {
    return <Midden titel="Deze tablet hangt niet aan een bord" tekst="Vraag de wedstrijdtafel om de tablet aan een bord te hangen (Borden → Verhangen)." />;
  }
  if (data.bordModus === "handmatig") {
    return (
      <div data-scherm="handmatig" className="h-full">
        <Midden titel="Dit bord wordt handmatig afgehandeld" tekst="Vul het wedstrijdbriefje in en geef de uitslag door aan de wedstrijdtafel." />
      </div>
    );
  }
  switch (w.soort) {
    case "voor-start":
      return <div data-scherm="voor-start" className="h-full"><Midden titel="Wachten op de start" tekst={`${data.toernooi.naam} is nog niet begonnen. De eerste wedstrijd verschijnt hier vanzelf.`} /></div>;
    case "indeling":
      return <div data-scherm="indeling" className="h-full"><Midden titel="De poules worden gemaakt…" tekst="Zo meteen verschijnt hier het speelschema van dit bord." /></div>;
    case "poules":
      // tablet: de poulewedstrijd die nu aan de beurt is scoren; anders (of als alles gespeeld is) het schema
      if (w.huidig && data.wedstrijd?.sleutel === w.huidig.sleutel) {
        return <Wedstrijd w={w.huidig} data={data} nieuw={nieuw} tellerKiezen={tellerKiezen} post={post} ververs={ververs} meld={meld} />;
      }
      return <Poules poules={w.poules} />;
    case "bord-uit":
      return <div data-scherm="bord-uit" className="h-full"><Midden titel="Dit bord staat uit" tekst="De wedstrijdtafel gebruikt dit bord nu niet." /></div>;
    case "wachten":
      return (
        <div data-scherm="wachten" className="h-full">
          <Midden titel="Wachten op de volgende wedstrijd" tekst={w.nogTeSpelen > 0 ? `Nog ${w.nogTeSpelen} ${w.nogTeSpelen === 1 ? "wedstrijd" : "wedstrijden"} te spelen in het toernooi.` : undefined}>
            <span className="mt-8 inline-block h-4 w-4 animate-ping rounded-full bg-accent" aria-hidden />
          </Midden>
        </div>
      );
    case "wedstrijd":
      return <Wedstrijd w={w.wedstrijd} data={data} nieuw={nieuw} tellerKiezen={tellerKiezen} post={post} ververs={ververs} meld={meld} />;
  }
}

function Poules({ poules }: { poules: Extract<BordAntwoord["weergave"], { soort: "poules" }>["poules"] }) {
  if (poules.length === 0) return <Midden titel="Geen poule op dit bord" tekst="Op dit bord wordt in de poulefase niet gespeeld." />;
  const metUitslagen = poules.some((p) => p.schema.some((g) => g.uitslag));
  const alles = poules.every((p) => p.klaar || p.schema.every((g) => g.uitslag));
  return (
    <div className="h-full overflow-y-auto p-5" data-scherm="poules">
      <p className="mb-4 text-center text-xl text-gedempt">
        {alles && metUitslagen ? "Alle poulewedstrijden op dit bord zijn gespeeld. De knock-out verschijnt hier vanzelf."
          : "Speel de wedstrijden in deze volgorde. De eindstand van de poule geef je door aan de wedstrijdtafel."}
      </p>
      <div className={`grid gap-5 ${poules.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {poules.map((p) => (
          <section key={p.naam} className="kaart" data-poule={p.naam}>
            <h2 className="mb-3 flex items-center gap-3 text-3xl font-black">
              Poule {p.naam}
              {p.klaar && <span className="pil bg-[#0f2f1d] text-base text-accent">Klaar</span>}
            </h2>
            <ol className="space-y-1">
              {p.schema.map((g) => (
                <li key={g.nr} className="grid grid-cols-[2.5rem_1fr_auto] items-baseline gap-3 rounded-lg px-2 py-1 text-xl odd:bg-vlak2" data-schema-regel={g.sleutel}>
                  <span className="text-gedempt tabular-nums">{g.nr}.</span>
                  <span className="font-semibold">
                    <span className={g.winnaar === g.a ? "text-accent" : ""}>{g.a}</span> <span className="text-gedempt">–</span> <span className={g.winnaar === g.b ? "text-accent" : ""}>{g.b}</span>
                  </span>
                  {g.uitslag ? <b className="tabular-nums" data-uitslag={g.uitslag}>{g.uitslag}</b>
                    : <span className="text-base text-gedempt">{g.teller ? `teller: ${g.teller}` : ""}</span>}
                </li>
              ))}
            </ol>
            {p.stand && (
              <table className="mt-4 w-full text-xl" data-tablet-stand={p.naam}>
                <thead><tr className="text-base text-gedempt"><th className="text-left">Stand</th><th className="text-right">W</th><th className="text-right">V</th><th className="text-right">Saldo</th></tr></thead>
                <tbody>
                  {p.stand.map((r) => (
                    <tr key={r.plek} className="border-t border-rand">
                      <td className="py-1 font-semibold"><span className="mr-2 text-gedempt tabular-nums">{r.plek}.</span>{r.naam}</td>
                      <td className="text-right tabular-nums">{r.gewonnen}</td><td className="text-right tabular-nums">{r.verloren}</td>
                      <td className="text-right tabular-nums">{r.saldo > 0 ? "+" + r.saldo : r.saldo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function Wedstrijd({ w, data, nieuw, tellerKiezen, post, ververs, meld }: { w: BordWedstrijd; data: BordAntwoord; nieuw: boolean } & Pick<Props, "tellerKiezen" | "post" | "ververs" | "meld">) {
  const rij = data.wedstrijd && data.wedstrijd.sleutel === w.sleutel ? data.wedstrijd : null;
  const melding = nieuw && (
    <p className="m-3 mb-0 animate-pulse rounded-xl bg-accent py-2 text-center text-2xl font-black text-black" data-nieuwe-wedstrijd>
      Nieuwe wedstrijd op dit bord!
    </p>
  );
  // de wedstrijd staat klaar op de server: scoren op de tablet
  if (rij) {
    return (
      <div className="flex h-full flex-col" data-scherm="wedstrijd" data-sleutel={w.sleutel}>
        {melding}
        <div className="min-h-0 flex-1">
          <Scoren key={rij.id} w={w} rij={rij} data={data} post={post} ververs={ververs} meld={meld}
            tellerKeuze={<Teller w={w} data={data} rij={rij} tellerKiezen={tellerKiezen} />} />
        </div>
      </div>
    );
  }
  // nog niet klaargezet (of de server is even niet bereikbaar): alleen tonen wie er speelt
  return (
    <div className="flex h-full flex-col p-5" data-scherm="wedstrijd" data-sleutel={w.sleutel}>
      {melding}
      <p className="text-center text-2xl font-bold uppercase tracking-wide text-accent" data-ronde>{w.ronde}</p>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 landscape:grid landscape:grid-cols-[1fr_auto_1fr]">
        <Naam d={w.a} personen={data.personen} kant="links" />
        <span className="text-4xl font-black text-gedempt">tegen</span>
        <Naam d={w.b} personen={data.personen} kant="rechts" />
      </div>
      <p className="text-center text-2xl text-gedempt" data-format>{formatTekst(w.format)}</p>
      <Teller w={w} data={data} rij={rij} tellerKiezen={tellerKiezen} />
    </div>
  );
}

function Naam({ d, personen, kant }: { d: BordDeelnemer; personen: Record<string, string>; kant: "links" | "rechts" }) {
  const leden = d.leden.length === 2 ? d.leden.map((id) => personen[id]).filter(Boolean) : [];
  const metTeam = leden.length === 2 && d.naam !== leden.join(" & ");
  return (
    <div className={`text-center ${kant === "links" ? "landscape:text-right" : "landscape:text-left"}`} data-deelnemer={d.naam}>
      <p className="break-words text-[clamp(2.5rem,6vw,6rem)] font-black leading-tight">{d.naam}</p>
      {metTeam && <p className="mt-1 text-2xl text-gedempt">{leden.join(" & ")}</p>}
    </div>
  );
}

function Teller({ w, data, rij, tellerKiezen }: { w: BordWedstrijd; data: BordAntwoord; rij: BordAntwoord["wedstrijd"]; tellerKiezen: Props["tellerKiezen"] }) {
  if (!w.teller) {
    return <p className="mt-4 text-center text-2xl" data-teller="">Teller: <b>regel zelf een teller</b></p>;
  }
  const leden = w.teller.leden.length === 2 ? w.teller.leden : [];
  // enkel (of koppels zonder bekende spelers): gewoon de naam
  if (leden.length !== 2 || !rij) {
    return (
      <p className="mt-4 text-center text-3xl" data-teller={w.teller.naam}>
        Teller: <b>{w.teller.naam}</b>
        {w.tellerWaarom && <span className="block text-base text-gedempt">{w.tellerWaarom}</span>}
      </p>
    );
  }
  // koppels: welke speler van het tellende koppel telt?
  const gekozen = rij.teller_persoon;
  return (
    <div className="mt-4 text-center" data-tellerkeuze={w.teller.naam}>
      <p className="text-2xl">
        Teller: <b>{w.teller.naam}</b> – {gekozen ? <>telt: <b data-teller-persoon>{data.personen[gekozen] ?? "?"}</b></> : <span className="text-let-op">wie telt er?</span>}
      </p>
      <div className="mt-3 flex justify-center gap-4">
        {leden.map((id) => (
          <button
            key={id}
            className={`${gekozen === id ? "knop-primair" : "knop"} min-w-56 text-2xl`}
            aria-pressed={gekozen === id}
            onClick={() => void tellerKiezen(rij.id, id)}
            data-kies-teller={data.personen[id] ?? id}
          >
            {data.personen[id] ?? "?"}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Midden({ titel, tekst, children }: { titel: string; tekst?: string; children?: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <FlightboardIcoon scorebord className="mb-7 size-24 drop-shadow-[0_18px_40px_rgb(45_212_191/.3)]" />
      <h2 className="text-5xl font-black">{titel}</h2>
      {tekst && <p className="mt-4 max-w-3xl text-2xl text-gedempt">{tekst}</p>}
      {children}
    </div>
  );
}
