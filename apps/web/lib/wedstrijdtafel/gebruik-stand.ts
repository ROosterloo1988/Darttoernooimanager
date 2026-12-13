"use client";
/*
 * Gedeelde toernooistand voor de wedstrijdtafel.
 *
 * Een actie is een functie die de stand aanpast (zoals in de offline app). De uitkomst is meteen
 * zichtbaar en wordt daarna opgeslagen met het versienummer waarop hij gebaseerd is. Heeft een ander
 * apparaat intussen iets gewijzigd, dan stuurt de database de actuele stand terug en wordt de actie
 * daarop opnieuw uitgevoerd. Wijzigingen van andere apparaten komen live binnen (realtime).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as D from "@dart/logica";
import type { Stand, ActieUitkomst } from "@dart/logica";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { browserClient } from "@/lib/supabase/client";

export type Stap = { id: number; label: string; op: string; ongedaan: boolean };
type Versie = { versie: number; stand: Stand | null };
type Antwoord = { ok: boolean; versie: number; stand?: Stand | Record<string, never>; label?: string; melding?: string };

const kopie = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const alsStand = (s: unknown): Stand | null => (D.isGeldigeStand(s) ? D.normaliseer(s) : null);
const foutTekst = (e: { message?: string } | null | undefined) => (e?.message ?? "onbekende fout").replace(/^.*?: /, "");

export function useStand(toernooiId: string, begin: Versie, beginStappen: Stap[], melding: (tekst: string, metOngedaan?: boolean) => void) {
  const [weergave, setWeergave] = useState<Versie>(begin);
  const [stappen, setStappen] = useState<Stap[]>(beginStappen);
  const [live, setLive] = useState(false);
  const [bezig, setBezig] = useState(0);
  const server = useRef<Versie>(begin);   // laatst bevestigd door de database
  const lokaal = useRef<Versie>(begin);   // inclusief acties die nog opgeslagen worden
  const wachtrij = useRef<Promise<void>>(Promise.resolve());
  const open = useRef(0);
  const nieuwsteBekend = useRef(begin.versie);
  const sb = browserClient();

  const toon = useCallback((v: Versie) => { lokaal.current = v; setWeergave(v); }, []);

  const stappenOphalen = useCallback(async () => {
    const { data } = await sb.from("toernooi_stappen").select("id, label, op, ongedaan").eq("toernooi_id", toernooiId).order("id", { ascending: false }).limit(15);
    if (data) setStappen(data as Stap[]);
  }, [sb, toernooiId]);

  const ophalen = useCallback(async () => {
    const { data } = await sb.from("toernooi_stand").select("versie, stand").eq("toernooi_id", toernooiId).maybeSingle();
    const v: Versie = data ? { versie: data.versie, stand: alsStand(data.stand) } : { versie: 0, stand: null };
    nieuwsteBekend.current = Math.max(nieuwsteBekend.current, v.versie);
    if (open.current === 0 && v.versie !== server.current.versie) { server.current = v; toon(v); }
    stappenOphalen();
  }, [sb, toernooiId, toon, stappenOphalen]);

  /** Werk in de wachtrij uitvoeren (één tegelijk), daarna eventueel bijwerken naar de nieuwste stand. */
  const inWachtrij = useCallback((werk: () => Promise<void>) => {
    open.current++; setBezig(open.current);
    const p = wachtrij.current.then(werk).catch((e) => { melding("Niet opgeslagen: " + foutTekst(e)); }).finally(() => {
      open.current--; setBezig(open.current);
      if (open.current === 0) {
        toon(server.current);
        if (nieuwsteBekend.current > server.current.versie) ophalen(); else stappenOphalen();
      }
    });
    wachtrij.current = p;
    return p;
  }, [melding, toon, ophalen, stappenOphalen]);

  /** Actie uitvoeren: direct tonen, daarna opslaan (met versiecontrole). */
  const doe = useCallback((label: string, fn: (s: Stand) => ActieUitkomst, opties?: { metOngedaan?: boolean; ok?: string }): boolean => {
    if (!lokaal.current.stand) return false;
    const pas = (basis: Stand): Stand | string | null => {
      const s = kopie(basis);
      let r: ActieUitkomst;
      try { r = fn(s); } catch (e) { console.error(e); return "Er ging iets mis: " + (e as Error).message; }
      if (typeof r === "string") return r;
      if (r === false) return null;
      if (s.ko && s.phase === "knockout") D.koRefresh(s);
      return s;
    };
    const eerste = pas(lokaal.current.stand);
    if (typeof eerste === "string") { melding(eerste); return false; }
    if (!eerste) return false;
    const verwacht = lokaal.current.versie;
    toon({ versie: verwacht + 1, stand: eerste });
    if (opties?.ok) melding(opties.ok, opties.metOngedaan);
    inWachtrij(async () => {
      let stand: Stand = eerste, versie = verwacht;
      for (let poging = 0; poging < 5; poging++) {
        const { data, error } = await sb.rpc("stand_opslaan", { p_toernooi: toernooiId, p_versie: versie, p_stand: stand, p_label: label });
        if (error) { melding("Niet opgeslagen: " + foutTekst(error)); return; }
        const a = data as Antwoord;
        if (a.ok) { server.current = { versie: a.versie, stand }; nieuwsteBekend.current = Math.max(nieuwsteBekend.current, a.versie); return; }
        // een ander apparaat was eerder: actie opnieuw uitvoeren op de actuele stand
        server.current = { versie: a.versie, stand: alsStand(a.stand) };
        if (!server.current.stand) { melding("De stand is intussen op een ander apparaat gewijzigd."); return; }
        const opnieuw = pas(server.current.stand);
        if (typeof opnieuw === "string") { melding("Op een ander apparaat is intussen iets gewijzigd: " + opnieuw); return; }
        if (!opnieuw) return;
        stand = opnieuw; versie = a.versie;
      }
      melding("Opslaan lukt niet: er wordt te veel tegelijk gewijzigd. Probeer het opnieuw.");
    });
    return true;
  }, [sb, toernooiId, melding, toon, inWachtrij]);

  /** Stand direct vervangen door een RPC (starten, ongedaan, opnieuw). */
  const rpcStand = useCallback((fn: string, args: Record<string, unknown>, okTekst: (a: Antwoord) => string) => inWachtrij(async () => {
    const { data, error } = await sb.rpc(fn, { p_toernooi: toernooiId, ...args });
    if (error) { melding(foutTekst(error)); return; }
    const a = data as Antwoord;
    if (!a.ok) {
      if (a.melding) { melding(a.melding); return; }
      server.current = { versie: a.versie, stand: alsStand(a.stand) };
      melding("Op een ander apparaat is intussen iets gewijzigd. Probeer het opnieuw.");
      return;
    }
    server.current = { versie: a.versie, stand: alsStand(a.stand) };
    nieuwsteBekend.current = Math.max(nieuwsteBekend.current, a.versie);
    melding(okTekst(a));
  }), [sb, toernooiId, melding, inWachtrij]);

  const starten = useCallback(() => rpcStand("toernooi_starten", { p_versie: lokaal.current.versie }, () => "Inschrijving gesloten – kies een poule-indeling"), [rpcStand]);
  const ongedaan = useCallback(() => rpcStand("stand_ongedaan", {}, (a) => "Ongedaan gemaakt: " + a.label), [rpcStand]);
  const opnieuw = useCallback(() => rpcStand("stand_opnieuw", {}, (a) => "Opnieuw uitgevoerd: " + a.label), [rpcStand]);
  /** Terug naar de inschrijving (stand leeg); te herstellen met ongedaan maken. */
  const heropenen = useCallback(() => inWachtrij(async () => {
    const { data, error } = await sb.rpc("stand_opslaan", { p_toernooi: toernooiId, p_versie: lokaal.current.versie, p_stand: {}, p_label: "Inschrijving heropend" });
    if (error) { melding(foutTekst(error)); return; }
    const a = data as Antwoord;
    if (!a.ok) { server.current = { versie: a.versie, stand: alsStand(a.stand) }; melding("Op een ander apparaat is intussen iets gewijzigd. Probeer het opnieuw."); return; }
    server.current = { versie: a.versie, stand: null };
    melding("Inschrijving heropend", true);
  }), [sb, toernooiId, melding, inWachtrij]);

  // live: wijzigingen van andere apparaten
  useEffect(() => {
    let kanaal: RealtimeChannel | null = null, gestopt = false;
    (async () => {
      const { data } = await sb.auth.getSession();
      if (gestopt) return;
      if (data.session) await sb.realtime.setAuth(data.session.access_token);
      kanaal = sb.channel(`stand-${toernooiId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "toernooi_stand", filter: `toernooi_id=eq.${toernooiId}` }, (p) => {
          const v = (p.new as { versie?: number })?.versie ?? 0;
          nieuwsteBekend.current = Math.max(nieuwsteBekend.current, v);
          if (open.current === 0 && v !== server.current.versie) ophalen();
        })
        .subscribe((status: string) => { setLive(status === "SUBSCRIBED"); if (status === "SUBSCRIBED") ophalen(); });
    })();
    const zicht = () => { if (document.visibilityState === "visible") ophalen(); };
    document.addEventListener("visibilitychange", zicht);
    const t = setInterval(() => { if (open.current === 0) ophalen(); }, 30000);
    return () => { gestopt = true; clearInterval(t); document.removeEventListener("visibilitychange", zicht); if (kanaal) sb.removeChannel(kanaal); };
  }, [sb, toernooiId, ophalen]);

  return { stand: weergave.stand, versie: weergave.versie, stappen, live, bezig: bezig > 0, doe, starten, ongedaan, opnieuw, heropenen, ophalen };
}
