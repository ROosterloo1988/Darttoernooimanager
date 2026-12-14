"use client";
/*
 * Gedeelde toernooistand voor de wedstrijdtafel, ook zonder internet.
 *
 * Een actie is een functie die de stand aanpast (zoals in de offline app). De uitkomst is meteen
 * zichtbaar en komt in een wachtrij die op volgorde wordt opgeslagen, met het versienummer waarop
 * hij gebaseerd is. Heeft een ander apparaat intussen iets gewijzigd, dan wordt de actie opnieuw
 * uitgevoerd op de actuele stand. Wijzigingen van andere apparaten komen live binnen (realtime).
 *
 * Valt de verbinding weg, dan blijft alles werken: de wachtrij wordt op dit apparaat bewaard
 * (localStorage, ook na herladen) en opgeslagen zodra er weer verbinding is. Is de pagina intussen
 * herladen, dan is de actie zelf niet meer bekend; dan wordt de wijziging van die stap (voor → na)
 * samengevoegd met de serverstand. Botst die met een wijziging van een ander apparaat (bijv. een andere
 * winnaar voor dezelfde wedstrijd), dan wordt de stap overgeslagen en gemeld.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as D from "@dart/logica";
import type { Stand, ActieUitkomst } from "@dart/logica";
import { gelijk, samenvoegen, toepassen, verschil, type Wijziging } from "@dart/logica/sync";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { browserClient } from "@/lib/supabase/client";

export type Stap = { id: number; label: string; op: string; ongedaan: boolean };
type Versie = { versie: number; stand: Stand | null };
type Antwoord = { ok: boolean; versie: number; stand?: Stand | Record<string, never>; label?: string; melding?: string };
type Actie = (s: Stand) => ActieUitkomst;
/** Stap die nog opgeslagen moet worden. w = wijzigingen t.o.v. de vorige stap (om te bewaren). */
type Wachtend = { label: string; na: Stand; w: Wijziging[]; fn?: Actie };
type Bewaard = { v: 1; server: Versie; voor?: Stand | null; stappen?: { label: string; w: Wijziging[] }[] };
type Fout = { message?: string } | null | undefined;

const kopie = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const alsStand = (s: unknown): Stand | null => (D.isGeldigeStand(s) ? D.normaliseer(s) : null);
const foutTekst = (e: Fout) => (e?.message ?? "onbekende fout").replace(/^.*?: /, "");
const meervoud = (n: number, een: string, meer: string) => n + " " + (n === 1 ? een : meer);
/** Geen antwoord van de server (geen internet, server onbereikbaar). */
function netwerkfout(e: Fout, status?: number): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return status === 0 || /failed to fetch|fetch failed|networkerror|network request|load failed|timed? ?out/i.test(e?.message ?? "");
}
export const offlineSleutel = (toernooiId: string) => `wedstrijdtafel.${toernooiId}.offline`;

/** Actie uitvoeren op een kopie. Geeft de nieuwe stand, een foutmelding, of null (niets te doen). */
function uitvoeren(fn: Actie, basis: Stand): Stand | string | null {
  const s = kopie(basis);
  let r: ActieUitkomst;
  try { r = fn(s); } catch (e) { console.error(e); return "Er ging iets mis: " + (e as Error).message; }
  if (typeof r === "string") return r;
  if (r === false) return null;
  if (s.ko && s.phase === "knockout") D.koRefresh(s);
  return s;
}

export function useStand(toernooiId: string, begin: Versie, beginStappen: Stap[], melding: (tekst: string, metOngedaan?: boolean) => void) {
  const [weergave, setWeergave] = useState<Versie>(begin);
  const [stappen, setStappen] = useState<Stap[]>(beginStappen);
  const [live, setLive] = useState(false);
  const [offline, setOffline] = useState(false);
  const [bezig, setBezig] = useState(0);
  const [wachtend, setWachtend] = useState<string[]>([]);
  const server = useRef<Versie>(begin);     // laatst bevestigd door de database
  const voor = useRef<Stand | null>(null);  // stand vóór de eerste wachtende stap
  const rij = useRef<Wachtend[]>([]);       // nog op te slaan stappen, op volgorde
  const slot = useRef<Promise<void>>(Promise.resolve());
  const open = useRef(0);
  const syncGepland = useRef(false);
  const offlineRef = useRef(false);
  const offlineGeweest = useRef(false);
  const nieuwsteBekend = useRef(begin.versie);
  const ophalenRef = useRef<() => void>(() => {});
  const sb = browserClient();
  const sleutel = offlineSleutel(toernooiId);

  const lokaal = (): Versie => {
    const n = rij.current.length;
    return n ? { versie: server.current.versie + n, stand: rij.current[n - 1].na } : server.current;
  };
  const toon = useCallback(() => {
    const n = rij.current.length;
    setWeergave(n ? { versie: server.current.versie + n, stand: rij.current[n - 1].na } : server.current);
    setWachtend(rij.current.map((x) => x.label));
  }, []);
  const bewaren = useCallback(() => {
    const b: Bewaard = { v: 1, server: server.current };
    if (rij.current.length) { b.voor = voor.current; b.stappen = rij.current.map((x) => ({ label: x.label, w: x.w })); }
    try { localStorage.setItem(sleutel, JSON.stringify(b)); } catch { /* opslag vol of niet beschikbaar: de wachtrij staat nog in het geheugen */ }
  }, [sleutel]);

  const zetOffline = useCallback((v: boolean) => {
    if (offlineRef.current === v) return;
    offlineRef.current = v; setOffline(v);
    if (v) {
      offlineGeweest.current = true;
      melding("Geen verbinding. Je kunt gewoon doorgaan: wijzigingen worden op dit apparaat bewaard en opgeslagen zodra er weer verbinding is.");
    }
  }, [melding]);

  const stappenOphalen = useCallback(async () => {
    const { data } = await sb.from("toernooi_stappen").select("id, label, op, ongedaan").eq("toernooi_id", toernooiId).order("id", { ascending: false }).limit(15);
    if (data) setStappen(data as Stap[]);
  }, [sb, toernooiId]);

  /** Werk één tegelijk uitvoeren (opslaan, ongedaan maken, …); daarna de weergave bijwerken. */
  const exclusief = useCallback((werk: () => Promise<void>) => {
    open.current++; setBezig(open.current);
    const p = slot.current.then(werk).catch((e) => { melding("Niet opgeslagen: " + foutTekst(e)); }).finally(() => {
      open.current--; setBezig(open.current);
      if (open.current === 0) {
        toon(); bewaren();
        if (!offlineRef.current) {
          if (nieuwsteBekend.current > server.current.versie && !rij.current.length) ophalenRef.current();
          else stappenOphalen();
        }
      }
    });
    slot.current = p;
    return p;
  }, [melding, toon, bewaren, stappenOphalen]);

  /** Eerste wachtende stap is afgehandeld (opgeslagen of overgeslagen). */
  const afvoeren = () => { const x = rij.current.shift(); if (x) voor.current = x.na; };

  /** Wachtrij opslaan, op volgorde. Stopt bij geen verbinding (later opnieuw). */
  const synchroniseren = useCallback(() => {
    if (syncGepland.current || !rij.current.length) return;
    syncGepland.current = true;
    exclusief(async () => {
      syncGepland.current = false;
      const metVertraging = offlineGeweest.current;
      let opgeslagen = 0, pogingen = 0;
      const overgeslagen: string[] = [];
      while (rij.current.length) {
        const x = rij.current[0], sv = server.current.stand;
        let kandidaat: Stand;
        if (gelijk(sv, voor.current)) kandidaat = x.na;           // niemand anders wijzigde iets
        else if (x.fn && sv) {                                     // actie opnieuw uitvoeren op de actuele stand
          const r = uitvoeren(x.fn, sv);
          if (typeof r === "string") { melding("Op een ander apparaat is intussen iets gewijzigd: " + r); afvoeren(); continue; }
          if (!r) { afvoeren(); continue; }
          kandidaat = r;
        } else {                                                   // na herladen: wijziging samenvoegen
          const u = samenvoegen(sv, voor.current, x.na);
          if (u.conflict !== undefined) { overgeslagen.push(x.label); afvoeren(); continue; }
          kandidaat = u.stand;
        }
        const { data, error, status } = await sb.rpc("stand_opslaan", { p_toernooi: toernooiId, p_versie: server.current.versie, p_stand: kandidaat, p_label: x.label });
        if (error) {
          if (netwerkfout(error, status)) { zetOffline(true); break; }
          if (status === 401 && pogingen++ < 3) { await sb.auth.refreshSession(); continue; }
          melding("Niet opgeslagen: " + x.label + " – " + foutTekst(error)); afvoeren(); continue;
        }
        zetOffline(false);
        const a = data as Antwoord;
        if (a.ok) {
          server.current = { versie: a.versie, stand: kandidaat };
          nieuwsteBekend.current = Math.max(nieuwsteBekend.current, a.versie);
          afvoeren(); opgeslagen++; pogingen = 0;
          continue;
        }
        // een ander apparaat was eerder: met de actuele stand opnieuw proberen
        server.current = { versie: a.versie, stand: alsStand(a.stand) };
        nieuwsteBekend.current = Math.max(nieuwsteBekend.current, a.versie);
        if (++pogingen > 8) { melding("Opslaan lukt niet: er wordt te veel tegelijk gewijzigd (" + x.label + ")."); afvoeren(); pogingen = 0; }
        bewaren();
      }
      if (!rij.current.length && metVertraging && !offlineRef.current) {
        offlineGeweest.current = false;
        if (opgeslagen) melding("Verbinding hersteld: " + meervoud(opgeslagen, "wijziging", "wijzigingen") + " opgeslagen.");
      }
      if (overgeslagen.length) {
        melding(meervoud(overgeslagen.length, "wijziging is", "wijzigingen zijn") + " niet verwerkt omdat op een ander apparaat hetzelfde anders is ingevuld: " + overgeslagen.join(", ") + ". Controleer dit.");
      }
    });
  }, [sb, toernooiId, melding, exclusief, zetOffline, bewaren]);

  const ophalen = useCallback(async () => {
    const { data, error, status } = await sb.from("toernooi_stand").select("versie, stand").eq("toernooi_id", toernooiId).maybeSingle();
    if (error) { if (netwerkfout(error, status)) zetOffline(true); return; }
    zetOffline(false);
    const v: Versie = data ? { versie: data.versie, stand: alsStand(data.stand) } : { versie: 0, stand: null };
    nieuwsteBekend.current = Math.max(nieuwsteBekend.current, v.versie);
    if (open.current === 0 && v.versie !== server.current.versie) { server.current = v; toon(); bewaren(); }
    if (rij.current.length) synchroniseren(); else stappenOphalen();
  }, [sb, toernooiId, toon, bewaren, zetOffline, synchroniseren, stappenOphalen]);
  useEffect(() => { ophalenRef.current = ophalen; }, [ophalen]);

  // bewaarde wachtrij (en laatst bekende stand) van dit apparaat herstellen, bijv. na herladen zonder internet
  useEffect(() => {
    let b: Bewaard | null = null;
    try { b = JSON.parse(localStorage.getItem(sleutel) || "null"); } catch { b = null; }
    if (!b || b.v !== 1 || !b.server) return;
    if (b.server.versie > server.current.versie) server.current = { versie: b.server.versie, stand: alsStand(b.server.stand) };
    if (b.stappen?.length && b.voor !== undefined) {
      let s = alsStand(b.voor);
      voor.current = s;
      rij.current = [];
      for (const x of b.stappen) { s = alsStand(toepassen(s, x.w)); if (!s) break; rij.current.push({ label: x.label, na: s, w: x.w }); }
    }
    toon();
    if (rij.current.length) synchroniseren();
  }, [sleutel, toon, synchroniseren]);

  /** Actie uitvoeren: direct tonen, in de wachtrij zetten en opslaan zodra dat kan. */
  const doe = useCallback((label: string, fn: Actie, opties?: { metOngedaan?: boolean; ok?: string }): boolean => {
    const basis = lokaal().stand;
    if (!basis) return false;
    const na = uitvoeren(fn, basis);
    if (typeof na === "string") { melding(na); return false; }
    if (!na) return false;
    if (!rij.current.length) voor.current = basis;
    rij.current.push({ label, na, fn, w: verschil(basis, na) });
    toon(); bewaren();
    if (opties?.ok) melding(opties.ok, opties.metOngedaan);
    if (!offlineRef.current || navigator.onLine) synchroniseren();
    return true;
  }, [melding, toon, bewaren, synchroniseren]);

  /** Stand direct vervangen door een RPC (starten, ongedaan, opnieuw, heropenen); alleen met verbinding. */
  const rpcStand = useCallback((fn: string, args: () => Record<string, unknown>, okTekst: (a: Antwoord) => string, nieuw?: Stand | null) => {
    if (offlineRef.current && rij.current.length) { melding("Dit kan pas weer als er verbinding is en de wachtende wijzigingen zijn opgeslagen."); return Promise.resolve(); }
    synchroniseren();
    return exclusief(async () => {
      if (rij.current.length) { melding("Dit kan pas weer als er verbinding is en de wachtende wijzigingen zijn opgeslagen."); return; }
      const { data, error, status } = await sb.rpc(fn, { p_toernooi: toernooiId, ...args() });
      if (error) {
        if (netwerkfout(error, status)) { zetOffline(true); melding("Dit kan pas weer als er verbinding is."); return; }
        melding(foutTekst(error)); return;
      }
      zetOffline(false);
      const a = data as Antwoord;
      if (!a.ok) {
        if (a.melding) { melding(a.melding); return; }
        server.current = { versie: a.versie, stand: alsStand(a.stand) };
        melding("Op een ander apparaat is intussen iets gewijzigd. Probeer het opnieuw.");
        return;
      }
      server.current = { versie: a.versie, stand: nieuw !== undefined ? nieuw : alsStand(a.stand) };
      nieuwsteBekend.current = Math.max(nieuwsteBekend.current, a.versie);
      melding(okTekst(a), fn === "stand_opslaan");
    });
  }, [sb, toernooiId, melding, exclusief, zetOffline, synchroniseren]);

  const starten = useCallback(() => rpcStand("toernooi_starten", () => ({ p_versie: server.current.versie }), () => "Inschrijving gesloten – kies een poule-indeling"), [rpcStand]);
  /** Ongedaan maken: een stap die nog niet is opgeslagen wordt hier ter plekke teruggedraaid (ook zonder internet). */
  const ongedaan = useCallback(() => {
    const inBehandeling = open.current > 0 && !offlineRef.current ? 1 : 0;
    if (rij.current.length > inBehandeling) {
      const x = rij.current.pop()!;
      toon(); bewaren();
      melding("Ongedaan gemaakt: " + x.label);
      return Promise.resolve();
    }
    if (offlineRef.current) { melding("Ongedaan maken van opgeslagen stappen kan pas weer als er verbinding is."); return Promise.resolve(); }
    return rpcStand("stand_ongedaan", () => ({}), (a) => "Ongedaan gemaakt: " + a.label);
  }, [rpcStand, toon, bewaren, melding]);
  const opnieuw = useCallback(() => rpcStand("stand_opnieuw", () => ({}), (a) => "Opnieuw uitgevoerd: " + a.label), [rpcStand]);
  /** Terug naar de inschrijving (stand leeg); te herstellen met ongedaan maken. */
  const heropenen = useCallback(() => rpcStand("stand_opslaan", () => ({ p_versie: server.current.versie, p_stand: {}, p_label: "Inschrijving heropend" }), () => "Inschrijving heropend", null), [rpcStand]);
  /** Hele stand vervangen (import van een back-up); met verbinding, als één stap die ongedaan gemaakt kan worden. */
  const vervangen = useCallback((stand: Stand, label: string) => rpcStand("stand_opslaan", () => ({ p_versie: server.current.versie, p_stand: stand, p_label: label }), () => label, stand), [rpcStand]);

  // live: wijzigingen van andere apparaten; verbinding in de gaten houden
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
    const weg = () => zetOffline(true);
    const terug = () => ophalen();
    document.addEventListener("visibilitychange", zicht);
    window.addEventListener("offline", weg);
    window.addEventListener("online", terug);
    if (navigator.onLine === false) zetOffline(true);
    // elke 30 s bijwerken; zonder verbinding elke 5 s kijken of hij terug is
    let tik = 0;
    const t = setInterval(() => {
      tik++;
      if (offlineRef.current ? navigator.onLine !== false : tik % 6 === 0 && open.current === 0) ophalen();
    }, 5000);
    return () => {
      gestopt = true; clearInterval(t);
      document.removeEventListener("visibilitychange", zicht);
      window.removeEventListener("offline", weg); window.removeEventListener("online", terug);
      if (kanaal) sb.removeChannel(kanaal);
    };
  }, [sb, toernooiId, ophalen, zetOffline]);

  return {
    stand: weergave.stand, versie: weergave.versie, stappen, live: live && !offline, offline, wachtend,
    bezig: bezig > 0, doe, starten, ongedaan, opnieuw, heropenen, vervangen, ophalen,
  };
}
