"use client";
/*
 * Bordtablet. Zonder token: koppelscherm (6 cijfers, of ?code= uit de QR-code). Met token: haalt het bord op
 * bij elk seintje van de server (broadcast op het geheime kanaal bord:<kanaal>), elke 20 seconden en als
 * het scherm weer zichtbaar wordt. Houdt het scherm aan (wake lock) en kan schermvullend/liggend.
 *
 * Offline (fase 6): de service worker bewaart de pagina, en het laatst opgehaalde bord staat in localStorage
 * (`dt-bord-laatst`). Zo start de tablet ook zonder verbinding op met de wedstrijd waar hij mee bezig was. Bij elke
 * melding gaan de stand en de wachtrij van het scoren mee (`scoorStatus`), voor het bordenoverzicht van de admin.
 */
import { FlightboardIcoon } from "@/components/merk";
import { ScorebordInstalleren, useScorebordApp } from "./installeren";
import { useCallback, useEffect, useRef, useState } from "react";
import { browserClient } from "@/lib/supabase/client";
import type { BordAntwoord, BordFout } from "@/lib/bord/types";
import { BordInhoud, Midden } from "./weergaven";
import { scoorStatus, verweesdeInvoer, type Post } from "./scoren";

const TOKEN = "dt-bord-token";
const NAAM = "dt-bord-naam";
const LAATST = "dt-bord-laatst";      // { token, data }: het laatst opgehaalde bord, voor opstarten zonder verbinding

function laatsteBord(token: string): BordAntwoord | null {
  try {
    const x = JSON.parse(localStorage.getItem(LAATST) ?? "null") as { token?: string; data?: BordAntwoord } | null;
    return x && x.token === token && x.data?.weergave ? x.data : null;
  } catch { return null; }
}
const PEIL_MS = 20_000;

type Verbinding = "verbonden" | "bezig" | "geen";

export function Bordtablet({ code: qrCode }: { code: string | null }) {
  const [token, setToken] = useState<string | null | undefined>(undefined); // undefined = nog niet gelezen
  // de code uit de QR-link wordt één keer gebruikt (niet opnieuw na ontkoppelen)
  const [code, setCode] = useState(qrCode);
  const [melding, setMelding] = useState<string | null>(null);
  useEffect(() => {
    const oud = localStorage.getItem(TOKEN);
    if (oud && qrCode) {
      // nieuwe QR-code gescand op een gekoppelde tablet: eerst de oude koppeling opheffen
      localStorage.removeItem(TOKEN);
      void fetch("/api/bord/ontkoppelen", { method: "POST", headers: { Authorization: "Bearer " + oud } }).catch(() => null);
      setToken(null);
    } else setToken(oud);
  }, [qrCode]);

  const gekoppeld = (t: string) => {
    localStorage.setItem(TOKEN, t);
    setMelding(null);
    setCode(null);
    setToken(t);
    if (location.search) history.replaceState(null, "", "/bord");
  };
  const ontkoppeld = (tekst: string | null) => {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(LAATST);
    setMelding(tekst);
    setCode(null);
    setToken(null);
  };

  if (token === undefined) return <main className="min-h-screen bg-achtergrond" />;
  if (!token) return <Koppelscherm code={code} melding={melding} klaar={gekoppeld} />;
  return <Bord key={token} token={token} ontkoppeld={ontkoppeld} />;
}

/* ---------------- koppelen ---------------- */

function Koppelscherm({ code, melding, klaar }: { code: string | null; melding: string | null; klaar: (token: string) => void }) {
  const [cijfers, setCijfers] = useState(code ?? "");
  const [naam, setNaam] = useState("");
  const [fout, setFout] = useState<string | null>(melding);
  const [bezig, setBezig] = useState(false);
  const automatisch = useRef(false);

  useEffect(() => { setNaam(localStorage.getItem(NAAM) ?? ""); }, []);

  const koppelen = useCallback(async (c: string) => {
    setBezig(true);
    setFout(null);
    try {
      const n = (document.getElementById("bord-naam") as HTMLInputElement | null)?.value.trim() ?? "";
      if (n) localStorage.setItem(NAAM, n);
      const r = await fetch("/api/bord/koppelen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c, naam: n }) });
      const d = (await r.json().catch(() => ({}))) as { token?: string } & Partial<BordFout>;
      if (!r.ok || !d.token) { setFout(d.fout ?? "Koppelen is niet gelukt."); return; }
      klaar(d.token);
    } catch {
      setFout("Geen verbinding met de server. Controleer de wifi en probeer het opnieuw.");
    } finally {
      setBezig(false);
    }
  }, [klaar]);

  // code uit de QR-code: meteen koppelen
  useEffect(() => {
    if (code && !automatisch.current) { automatisch.current = true; void koppelen(code); }
  }, [code, koppelen]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-achtergrond p-6" data-koppelscherm>
      <form
        className="kaart w-full max-w-xl text-center"
        onSubmit={(e) => { e.preventDefault(); if (/^[0-9]{6}$/.test(cijfers)) void koppelen(cijfers); else setFout("Vul de 6 cijfers van de koppelcode in."); }}
      >
        <FlightboardIcoon scorebord className="mx-auto size-16" />
        <p className="mt-3 text-sm font-bold tracking-wide text-gedempt" data-merk="scorebord">Flightboard <span className="merk-verloop">Scorebord</span></p>
        <h1 className="mt-2 text-3xl font-bold">Tablet koppelen aan een bord</h1>
        <p className="mt-2 text-gedempt">
          Kies aan de wedstrijdtafel <b>Borden</b> → <b>Tablet koppelen</b>. Scan de QR-code met deze tablet, of typ de code hieronder.
        </p>
        <label className="sr-only" htmlFor="bord-code">Koppelcode</label>
        <input
          id="bord-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={cijfers}
          onChange={(e) => setCijfers(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          className="invoer mx-auto mt-5 block w-full max-w-sm text-center font-mono text-5xl tracking-[0.4em]"
          autoFocus
        />
        <label className="label mt-4 block text-left" htmlFor="bord-naam">Naam van deze tablet (optioneel)</label>
        <input id="bord-naam" className="invoer w-full" maxLength={40} value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="Bijv. Tablet 1" />
        {fout && <p className="mt-4 rounded-lg bg-[#3a1416] p-3 font-semibold text-[#ffb4b6]" role="alert">{fout}</p>}
        <button className="knop-primair mt-5 w-full text-xl" disabled={bezig || cijfers.length !== 6}>{bezig ? "Bezig met koppelen…" : "Koppelen"}</button>
        <ScorebordInstalleren />
      </form>
    </main>
  );
}

/* ---------------- gekoppeld ---------------- */

function Bord({ token, ontkoppeld }: { token: string; ontkoppeld: (melding: string | null) => void }) {
  // laatst bekende bord meteen tonen (ook zonder verbinding); de eerste ophaalbeurt ververst het
  const [data, setData] = useState<BordAntwoord | null>(() => (typeof window === "undefined" ? null : laatsteBord(token)));
  const [verbinding, setVerbinding] = useState<Verbinding>("bezig");
  const [fout, setFout] = useState<string | null>(null);
  const [nieuw, setNieuw] = useState(false);
  const [bericht, setBericht] = useState<string | null>(null);   // van het scoren, blijft staan tot wegtikken
  const vorigeSleutel = useRef<string | null | undefined>(undefined);
  const bezig = useRef(false);
  const nogEens = useRef(false);
  const dataRef = useRef<BordAntwoord | null>(data);

  const ophalen = useCallback(async () => {
    if (bezig.current) { nogEens.current = true; return; }
    bezig.current = true;
    try {
      const d0 = dataRef.current;
      const status = {
        online: navigator.onLine,
        scherm: d0?.weergave.soort ?? null,
        sleutel: huidigeSleutel(d0),
        zichtbaar: document.visibilityState === "visible",
        ...(scoorStatus.wedstrijd ? {
          wedstrijd: scoorStatus.wedstrijd, stand: scoorStatus.stand, wachtrij: scoorStatus.wachtrij,
          bevestigen: scoorStatus.bevestigen, sync: scoorStatus.sync,
        } : {}),
      };
      const r = await fetch("/api/bord", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ status }),
        cache: "no-store",
      });
      const d = (await r.json().catch(() => null)) as (BordAntwoord & Partial<BordFout>) | null;
      if (r.status === 401 || d?.ontkoppeld) { ontkoppeld(d?.fout ?? "Deze tablet is ontkoppeld."); return; }
      if (!r.ok || !d || !d.weergave) { setVerbinding("verbonden"); setFout(d?.fout ?? "De server gaf een fout."); return; }
      setFout(null);
      setVerbinding("verbonden");
      if (d0?.wedstrijd?.id && d0.wedstrijd.id !== d.wedstrijd?.id) {
        const b = verweesdeInvoer(d.wedstrijd?.id ?? null);
        if (b) setBericht(b);
      }
      dataRef.current = d;
      setData(d);
      try { localStorage.setItem(LAATST, JSON.stringify({ token, data: d })); } catch { /* vol */ }
      const sleutel = huidigeSleutel(d);
      if (vorigeSleutel.current !== undefined && sleutel && sleutel !== vorigeSleutel.current) {
        setNieuw(true);
        navigator.vibrate?.([200, 100, 200]);
      }
      vorigeSleutel.current = sleutel;
    } catch {
      setVerbinding("geen");
    } finally {
      bezig.current = false;
      if (nogEens.current) { nogEens.current = false; void ophalen(); }
    }
  }, [token, ontkoppeld]);

  // ophalen: nu, elke 20 s, bij zichtbaar worden en bij online komen
  useEffect(() => {
    void ophalen();
    const t = setInterval(() => { void ophalen(); }, PEIL_MS);
    const zicht = () => { if (document.visibilityState === "visible") void ophalen(); };
    const online = () => void ophalen();
    const offline = () => setVerbinding("geen");
    document.addEventListener("visibilitychange", zicht);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", zicht);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [ophalen]);

  // seintjes van de server
  const kanaal = data?.kanaal;
  useEffect(() => {
    if (!kanaal) return;
    const sb = browserClient();
    let wacht: ReturnType<typeof setTimeout> | null = null;
    const ch = sb.channel("bord:" + kanaal)
      .on("broadcast", { event: "wijziging" }, () => {
        if (wacht) clearTimeout(wacht);
        wacht = setTimeout(() => { void ophalen(); }, 150);
      })
      // na (opnieuw) verbinden meteen ophalen: een seintje van vlak daarvoor is anders gemist
      .subscribe((status) => { if (status === "SUBSCRIBED") void ophalen(); });
    return () => { if (wacht) clearTimeout(wacht); void sb.removeChannel(ch); };
  }, [kanaal, ophalen]);

  // scherm aan houden
  useWakeLock();

  // "nieuwe wedstrijd" na een paar seconden weer weg
  useEffect(() => {
    if (!nieuw) return;
    const t = setTimeout(() => setNieuw(false), 6000);
    return () => clearTimeout(t);
  }, [nieuw]);

  const tellerKiezen = async (wedstrijd: string, persoon: string | null) => {
    const r = await fetch("/api/bord/teller", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ wedstrijd, persoon }),
    }).catch(() => null);
    if (!r) { setFout("Geen verbinding: de keuze is niet opgeslagen. Probeer het opnieuw."); return; }
    const d = (await r.json().catch(() => ({}))) as Partial<BordFout>;
    if (!r.ok) { setFout(d.fout ?? "Opslaan is niet gelukt."); return; }
    await ophalen();
  };

  // scoren: POST naar /api/bord/<pad>; null bij geen verbinding (de scoreschermen proberen het later opnieuw)
  const post = useCallback<Post>(async (pad, body) => {
    try {
      const r = await fetch("/api/bord" + pad, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const d = (await r.json().catch(() => null)) as unknown;
      if (r.status === 401) { ontkoppeld((d as Partial<BordFout> | null)?.fout ?? "Deze tablet is ontkoppeld."); return null; }
      return { status: r.status, data: d };
    } catch {
      return null;
    }
  }, [token, ontkoppeld]);
  const ververs = useCallback(() => { void ophalen(); }, [ophalen]);

  const zelfOntkoppelen = async () => {
    if (!confirm("Deze tablet ontkoppelen van het bord?")) return;
    await fetch("/api/bord/ontkoppelen", { method: "POST", headers: { Authorization: "Bearer " + token } }).catch(() => null);
    ontkoppeld(null);
  };

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-achtergrond select-none" data-bordtablet data-bord={data?.apparaat.bord ?? ""}>
      <Kopbalk data={data} verbinding={verbinding} ontkoppelen={zelfOntkoppelen} />
      {bericht && (
        <button className="mx-4 mt-3 rounded-lg bg-[#3a2d10] p-3 text-left text-lg font-semibold text-[#ffd58a]" role="alert" onClick={() => setBericht(null)} data-bord-bericht>
          {bericht} <span className="text-sm font-normal">(tik om te sluiten)</span>
        </button>
      )}
      {fout && <p className="mx-4 mt-3 rounded-lg bg-[#3a1416] p-3 text-center text-lg font-semibold text-[#ffb4b6]" role="alert" data-bord-fout>{fout}</p>}
      <div className="min-h-0 flex-1">
        {data ? <BordInhoud data={data} nieuw={nieuw} tellerKiezen={tellerKiezen} post={post} ververs={ververs} meld={setBericht} /> : <Midden titel="Verbinden…" />}
      </div>
    </main>
  );
}

function Kopbalk({ data, verbinding, ontkoppelen }: { data: BordAntwoord | null; verbinding: Verbinding; ontkoppelen: () => void }) {
  const [klok, setKlok] = useState("");
  const [menu, setMenu] = useState(false);
  const app = useScorebordApp();
  useEffect(() => {
    const tik = () => setKlok(new Date().toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }));
    tik();
    const t = setInterval(tik, 10_000);
    return () => clearInterval(t);
  }, []);
  const kleur = verbinding === "verbonden" ? "bg-accent" : verbinding === "bezig" ? "bg-let-op" : "bg-gevaar";
  const tekst = verbinding === "verbonden" ? "Verbonden" : verbinding === "bezig" ? "Verbinden…" : "Geen verbinding";
  return (
    <header className="flex items-center gap-4 border-b border-rand bg-vlak px-4 py-2">
      <span className="rounded-xl bg-accent px-4 py-1 text-2xl font-black text-black" data-bordnummer>
        {data?.apparaat.bord ? `Bord ${data.apparaat.bord}` : "Geen bord"}
      </span>
      <span className="min-w-0 flex-1 truncate text-lg font-semibold text-gedempt">{data?.toernooi.naam ?? ""}</span>
      <span className="flex items-center gap-2 text-sm text-gedempt" data-verbinding={verbinding}>
        <span className={`inline-block h-3 w-3 rounded-full ${kleur}`} aria-hidden />{tekst}
      </span>
      <span className="text-xl font-bold tabular-nums">{klok}</span>
      <div className="relative">
        <button className="knop px-3 py-1 text-xl" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>⋮</button>
        {menu && (
          <div className="absolute right-0 z-20 mt-2 w-60 rounded-xl border border-rand bg-vlak2 p-2 shadow-xl">
            <button className="knop w-full justify-start" onClick={() => { setMenu(false); void schermvullend(); }}>⛶ Schermvullend</button>
            {app.kan && !app.alsApp && (
              <button className="knop mt-2 w-full justify-start" data-scorebord-installeren="menu" onClick={() => { setMenu(false); void app.installeer(); }}>📲 Scorebord-app installeren</button>
            )}
            <button className="knop mt-2 w-full justify-start text-[#ffb4b6]" onClick={() => { setMenu(false); ontkoppelen(); }}>Ontkoppelen</button>
            {data && <p className="mt-2 px-2 text-xs text-gedempt">{data.apparaat.naam}</p>}
          </div>
        )}
      </div>
    </header>
  );
}

/** Sleutel van de wedstrijd die nu op het bord gespeeld wordt (knock-out of poule). */
function huidigeSleutel(d: BordAntwoord | null): string | null {
  if (!d) return null;
  if (d.weergave.soort === "wedstrijd") return d.weergave.wedstrijd.sleutel;
  if (d.weergave.soort === "poules") return d.weergave.huidig?.sleutel ?? null;
  return null;
}

async function schermvullend() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await o.lock?.("portrait").catch(() => { /* niet overal ondersteund */ });
  } catch { /* niet ondersteund */ }
}

/** Scherm aan houden zolang de pagina zichtbaar is (opnieuw aanvragen na terugkomen). */
function useWakeLock() {
  useEffect(() => {
    type Slot = { release: () => Promise<void> };
    let slot: Slot | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Slot> } };
    const aanvragen = async () => {
      if (!nav.wakeLock || document.visibilityState !== "visible") return;
      try { slot = await nav.wakeLock.request("screen"); } catch { /* bijv. batterijbesparing */ }
    };
    void aanvragen();
    const zicht = () => { void aanvragen(); };
    document.addEventListener("visibilitychange", zicht);
    return () => { document.removeEventListener("visibilitychange", zicht); void slot?.release().catch(() => {}); };
  }, []);
}
