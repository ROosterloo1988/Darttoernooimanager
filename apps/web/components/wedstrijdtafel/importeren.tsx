"use client";
/*
 * Back-up van de offline app (of een eerdere online export) importeren.
 * De spelers worden gekoppeld aan personen van de organisator (op naam; nieuwe namen worden aangemaakt),
 * ingeschreven en aanwezig gezet. Hun id's in de stand worden vervangen door de persoon-id's, zodat
 * afronden en de spelershistorie gewoon werken. De import is één stap die ongedaan gemaakt kan worden.
 */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { Stand } from "@dart/logica";
import { backupLezen, dubbeleNamen, spelersVervangen } from "@dart/logica/sync";
import { browserClient } from "@/lib/supabase/client";
import { namenSplitsen } from "@dart/logica/deelnemers";
import type { Knop, ToernooiInfo } from "./context";

const FASE: Record<Stand["phase"], string> = { register: "inschrijving", pools: "poule-indeling", poolplay: "poules", knockout: "knock-out" };

export function ImportKnop({ info, heeftStand, offline, vervangen, heropenen, vraag, melding, klaar }: {
  info: ToernooiInfo; heeftStand: boolean; offline: boolean; klaar: () => void;
  vervangen: (s: Stand, label: string) => Promise<void>; heropenen: () => Promise<void>;
  vraag: <T>(titel: string, inhoud: ReactNode, knoppen: Knop<T>[]) => Promise<T | null>;
  melding: (tekst: string, metOngedaan?: boolean) => void;
}) {
  const invoer = useRef<HTMLInputElement>(null);
  const [bezig, setBezig] = useState(false);
  const router = useRouter();
  if (!info.isEigenaar) return null;

  const gekozen = async (f: File | undefined) => {
    if (!f) return;
    if (offline) { melding("Importeren kan alleen met verbinding."); return; }
    const st = backupLezen(await f.text());
    if (!st) { melding("Dit is geen geldig back-upbestand van Flightboard of de offline app."); return; }
    if (!st.players.length) { melding("De back-up bevat geen spelers."); return; }
    const dubbel = dubbeleNamen(st);
    if (dubbel.length) { melding("De back-up bevat spelers met dezelfde naam (" + dubbel.join(", ") + "). Pas de namen eerst aan in de offline app."); return; }
    const ok = await vraag("Back-up importeren?", (
      <>
        <p>Toernooi <b>{st.name}</b> met <b>{st.players.length}</b> deelnemers ({FASE[st.phase]}).</p>
        <p>Alle deelnemers worden ingeschreven en aanwezig gezet (bestaande spelers worden op naam herkend).
          {st.phase === "register" ? " De inschrijving staat daarna open; sluit hem om de poules te maken." : " De huidige stand van dit toernooi wordt vervangen."} Dit kan daarna ongedaan gemaakt worden.</p>
      </>
    ), [{ label: "Annuleren", value: false }, { label: "Importeren", value: true, cls: "pri" }]);
    if (!ok) return;
    setBezig(true);
    try {
      let ids: string[];
      let deelnemers: { id: string; name: string; leden: string[] }[] | null = null;
      if (info.type === "koppels") {
        // offline app kent geen koppels: de naam van elke deelnemer is "Jan & Piet" (of een teamnaam met de spelers erin)
        const koppels = st.players.map((p) => {
          const n = namenSplitsen(p.name);
          return n ? { naam1: n[0], naam2: n[1], team: null } : null;
        });
        const fout = st.players.filter((_, i) => !koppels[i]).map((p) => p.name);
        if (fout.length) { melding("Dit is een koppeltoernooi: elke deelnemer in de back-up moet twee namen hebben, zoals \"Jan & Piet\". Niet gelukt bij: " + fout.slice(0, 5).join(", ") + (fout.length > 5 ? " …" : "")); return; }
        const { data, error } = await browserClient().rpc("koppels_koppelen", { p_toernooi: info.id, p_koppels: koppels, p_bezig: st.phase !== "register" });
        if (error) { melding("Importeren mislukt: " + error.message); return; }
        deelnemers = data as { id: string; name: string; leden: string[] }[];
        ids = deelnemers.map((d) => d.id);
      } else {
        const { data, error } = await browserClient().rpc("spelers_koppelen", { p_toernooi: info.id, p_namen: st.players.map((p) => p.name), p_bezig: st.phase !== "register" });
        if (error) { melding("Importeren mislukt: " + error.message); return; }
        ids = data as string[];
      }
      if (st.phase === "register") {
        if (heeftStand) await heropenen();
        melding(st.players.length + (deelnemers ? " koppels" : " spelers") + " ingeschreven en aanwezig gezet. Sluit de inschrijving om de poules te maken.");
      } else {
        const nieuw = spelersVervangen(st, Object.fromEntries(st.players.map((p, i) => [p.id, ids[i]])));
        nieuw.name = info.naam;
        if (deelnemers) {
          const per = new Map(deelnemers.map((d) => [d.id, d]));
          nieuw.players = nieuw.players.map((p) => ({ ...p, name: per.get(p.id)?.name ?? p.name, leden: per.get(p.id)?.leden }));
        }
        nieuw.seq = Math.max(nieuw.seq || 0, nieuw.players.length + 1);
        await vervangen(nieuw, "Back-up geïmporteerd (" + st.players.length + (deelnemers ? " koppels)" : " spelers)"));
      }
      klaar();
      router.refresh();
    } finally { setBezig(false); }
  };

  return (
    <>
      <button onClick={() => invoer.current?.click()} disabled={bezig} data-import>⬆ Back-up importeren</button>
      <input ref={invoer} type="file" accept=".json,application/json" hidden aria-label="Back-upbestand" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; gekozen(f); }} />
    </>
  );
}
