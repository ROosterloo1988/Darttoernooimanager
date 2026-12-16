"use client";
import { useTransition } from "react";
import { aanwezigZetten, betaaldZetten, lidAanwezigZetten, statusZetten, type ActieResultaat } from "@/lib/acties/inschrijvingen";
import { METHODES, type InschrijvingStatus } from "@/lib/inschrijving";

function useActie() {
  const [bezig, start] = useTransition();
  const doe = (f: () => Promise<ActieResultaat>) =>
    start(async () => {
      const r = await f();
      if (!r.ok) alert(r.fout);
    });
  return { bezig, doe };
}

/** Snelle knoppen per inschrijving: betaald en aanwezig aan/uit. */
export function SnelKnoppen({ toernooiId, id, status, betaald, methode, aanwezig, leden }: {
  toernooiId: string; id: string; status: InschrijvingStatus; betaald: boolean; methode: string | null; aanwezig: boolean;
  /** bij een koppel: per speler inchecken */
  leden?: { id: string; naam: string; aanwezig: boolean }[];
}) {
  const { bezig, doe } = useActie();
  return (
    <div className={`flex flex-wrap gap-2 ${bezig ? "opacity-60" : ""}`}>
      {betaald ? (
        <button className="knop-klein border-[#8a6d1f] text-[#ffd58a]" disabled={bezig} onClick={() => doe(() => betaaldZetten(toernooiId, id, null))} title="Betaling ongedaan maken">
          € Betaald{methode ? ` (${METHODES[methode as keyof typeof METHODES]?.toLowerCase() ?? methode})` : ""} ✓
        </button>
      ) : (
        <>
          <button className="knop-klein" disabled={bezig} onClick={() => doe(() => betaaldZetten(toernooiId, id, "contant"))}>€ Contant</button>
          <button className="knop-klein" disabled={bezig} onClick={() => doe(() => betaaldZetten(toernooiId, id, "tikkie"))}>€ Tikkie</button>
        </>
      )}
      {status !== "afgemeld" && leden?.length ? leden.map((l) => (
        <button
          key={l.id}
          className={`knop-klein ${l.aanwezig ? "border-accent text-[#8ff0b9]" : ""}`}
          disabled={bezig}
          data-lid={l.naam}
          onClick={() => {
            if (!l.aanwezig && status === "wachtlijst" && !confirm("Dit koppel staat op de wachtlijst. Toch inchecken (en dus laten meedoen)?")) return;
            doe(() => lidAanwezigZetten(toernooiId, l.id, !l.aanwezig));
          }}
        >
          {l.naam} {l.aanwezig ? "✓" : "inchecken"}
        </button>
      )) : status !== "afgemeld" && (
        <button
          className={`knop-klein ${aanwezig ? "border-accent text-[#8ff0b9]" : ""}`}
          disabled={bezig}
          onClick={() => {
            if (!aanwezig && status === "wachtlijst" && !confirm("Deze speler staat op de wachtlijst. Toch inchecken (en dus laten meedoen)?")) return;
            doe(() => aanwezigZetten(toernooiId, id, !aanwezig));
          }}
        >
          {aanwezig ? "Aanwezig ✓" : "Inchecken"}
        </button>
      )}
    </div>
  );
}

export function StatusKnoppen({ toernooiId, id, status }: { toernooiId: string; id: string; status: InschrijvingStatus }) {
  const { bezig, doe } = useActie();
  const naar = (s: InschrijvingStatus, vraag?: string) => () => {
    if (vraag && !confirm(vraag)) return;
    doe(() => statusZetten(toernooiId, id, s));
  };
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "afgemeld" && <button className="knop-klein" disabled={bezig} onClick={naar("afgemeld", "Deze speler afmelden? Als er een wachtlijst is, schuift de eerste automatisch door.")}>Afmelden</button>}
      {status !== "aangemeld" && <button className="knop-klein" disabled={bezig} onClick={naar("aangemeld")}>{status === "afgemeld" ? "Weer aanmelden" : "Toelaten (van wachtlijst)"}</button>}
      {status === "aangemeld" && <button className="knop-klein" disabled={bezig} onClick={naar("wachtlijst", "Deze speler naar de wachtlijst verplaatsen?")}>Naar wachtlijst</button>}
    </div>
  );
}
