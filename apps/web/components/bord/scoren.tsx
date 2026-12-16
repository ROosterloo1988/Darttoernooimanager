"use client";
/*
 * X01 scoren op de bordtablet, staand (zoals 3k en DartConnect); liggend werkt ook (twee kolommen).
 *
 * De tablet houdt de lijst beurten bij (ook ongedaan gemaakte) en stuurt na elke wijziging de hele lijst naar
 * /api/bord/beurten. De server rekent alles na met dezelfde X01-logica. Opnieuw sturen is veilig, dus valt de
 * verbinding even weg, dan gaat het vanzelf goed zodra die terug is (de lijst staat ook in localStorage).
 * Heeft de wedstrijdtafel de wedstrijd intussen aangepast, dan neemt de tablet de stand van de server over en
 * zegt dat duidelijk; er wordt nooit stil overschreven.
 *
 * Offline (fase 6): de tablet telt de wijzigingen die nog niet verzonden zijn, en "Uitslag bevestigen" zonder
 * verbinding komt in de wachtrij en gaat vanzelf zodra er verbinding is. De stand en de wachtrij gaan mee met elke
 * melding aan de server (`scoorStatus`), zodat de wedstrijdtafel per bord ziet hoe het ervoor staat.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatTekst, type BordDeelnemer, type BordWedstrijd } from "@dart/logica/bord";
import {
  beoordeel, corrigeer, laatsteOngedaan, minDarts, nieuweBeurt, vraagDubbel, x01Toestand,
  type Beurt, type BeurtUitkomst, type LegStart, type X01Invoer, type X01Toestand,
} from "@dart/logica/x01";
import type { BeurtenAntwoord, BordAntwoord, BordWedstrijdRij } from "@/lib/bord/types";

export type Post = (pad: string, body: unknown) => Promise<{ status: number; data: unknown } | null>;

const SNEL = [0, 26, 41, 45, 60, 81, 85, 100, 140, 180];
type Lokaal = {
  id: string; versie: number; begint: string | null; legStarts: LegStart[]; beurten: Beurt[];
  vuil: boolean;              // er staat nog iets dat niet verzonden is
  open?: number;              // aantal wijzigingen dat nog niet verzonden is
  bevestigen?: boolean;       // "Uitslag bevestigen" staat in de wachtrij (geen verbinding)
};
const OPSLAG = "dt-bord-w-";
// legs zonder keuze (enkel, of nog niet gekozen) komen als {} van de server: die zijn geen keuze
const uitServer = (r: BordWedstrijdRij, vorig?: Lokaal): Lokaal => ({
  id: r.id, versie: r.versie, begint: r.begint,
  legStarts: (r.legs ?? []).filter((l) => l.startspelers && Object.keys(l.startspelers).length > 0),
  beurten: r.beurten ?? [], vuil: false, open: 0,
  // een bevestiging in de wachtrij blijft staan zolang de wedstrijd uitgespeeld (en nog niet bevestigd) is
  bevestigen: !!vorig?.bevestigen && vorig.id === r.id && r.status === "uitgespeeld",
});
/** Hoe ver een lijst is: meer beurten (ook ongedaan gemaakte), startkeuzes of een beginner = verder. */
const voortgang = (l: Pick<Lokaal, "beurten" | "legStarts" | "begint">) => l.beurten.length * 1000 + l.legStarts.length * 10 + (l.begint ? 1 : 0);
/** Stand van de server overnemen? Niet als hier nog iets niet verzonden is, en niet als de server achterloopt
 *  (bijv. het bewaarde bord na opstarten zonder verbinding); wel als de wedstrijdtafel iets wijzigde (versie). */
function overnemen(l: Lokaal, r: BordWedstrijdRij): Lokaal {
  const s = uitServer(r, l);
  if (l.id !== r.id) return s;
  if (l.vuil) return l;
  if (r.versie !== l.versie || voortgang(s) >= voortgang(l)) return s;
  return l;
}

/**
 * Niet verzonden invoer (of een bevestiging in de wachtrij) van een wedstrijd die niet meer op het bord staat:
 * de wedstrijdtafel heeft hem afgehandeld terwijl de tablet geen verbinding had. Wist die invoer en geeft het
 * bericht voor de tablet terug (null = niets aan de hand).
 */
export function verweesdeInvoer(huidig: string | null): string | null {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(OPSLAG) || k === OPSLAG + huidig) continue;
      const x = JSON.parse(localStorage.getItem(k) ?? "null") as Lokaal | null;
      localStorage.removeItem(k);
      if (x && (x.vuil || x.bevestigen)) {
        return "De wedstrijdtafel heeft de vorige wedstrijd al afgehandeld. Wat op deze tablet nog niet verzonden was, is niet gebruikt.";
      }
    }
  } catch { /* geblokkeerd */ }
  return null;
}

/** Wat de tablet over het scoren meldt aan de server (gaat mee met elke melding; zie bordtablet.tsx). */
export type ScoorStatus = { wedstrijd: string | null; stand: string | null; wachtrij: number; bevestigen: boolean; sync: string | null };
export const scoorStatus: ScoorStatus = { wedstrijd: null, stand: null, wachtrij: 0, bevestigen: false, sync: null };

function uuid(): string {
  // randomUUID bestaat alleen in een beveiligde context (https)
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

type Vraag = { soort: "dubbel"; score: number } | { soort: "finish"; score: number; min: number; darts: number | null };

export function Scoren({ w, rij, data, post, ververs, tellerKeuze, meld }: {
  w: BordWedstrijd; rij: BordWedstrijdRij; data: BordAntwoord; post: Post; ververs: () => void; tellerKeuze: React.ReactNode;
  meld?: (tekst: string) => void;
}) {
  const [lok, setLok] = useState<Lokaal>(() => {
    try {
      const x = JSON.parse(localStorage.getItem(OPSLAG + rij.id) ?? "null") as Lokaal | null;
      // bewaarde lijst (niet verzonden, of verder dan het bewaarde bord na opstarten zonder verbinding)
      if (x && x.id === rij.id) return overnemen(x, rij);
    } catch { /* kapot: negeren */ }
    return uitServer(rij);
  });
  const lokRef = useRef(lok);
  lokRef.current = lok;
  const wijzigingen = useRef(0);
  const [sync, setSync] = useState<"ok" | "bezig" | "fout">("ok");
  const wasOffline = useRef(false);       // laatste poging mislukte: na herstel meteen opnieuw melden
  const [melding, setMelding] = useState<string | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [invoer, setInvoer] = useState("");
  const [vraag, setVraag] = useState<Vraag | null>(null);
  const [corr, setCorr] = useState<BeurtUitkomst | null>(null);
  const [legMelding, setLegMelding] = useState<string | null>(null);

  // nieuwe gegevens van de server overnemen, behalve als hier nog niet verzonden invoer staat
  useEffect(() => {
    setLok((l) => overnemen(l, rij));
  }, [rij]);
  // bewaren (ook na herladen) en oude wedstrijden opruimen
  useEffect(() => {
    try {
      localStorage.setItem(OPSLAG + lok.id, JSON.stringify(lok));
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(OPSLAG) && k !== OPSLAG + lok.id) localStorage.removeItem(k);
      }
    } catch { /* vol of geblokkeerd */ }
  }, [lok]);

  const inv: X01Invoer = useMemo(() => ({
    format: rij.format, a: { id: w.a.id, leden: w.a.leden }, b: { id: w.b.id, leden: w.b.leden },
    begint: lok.begint, legStarts: lok.legStarts, beurten: lok.beurten,
  }), [rij.format, w.a, w.b, lok]);
  const t = useMemo(() => x01Toestand(inv), [inv]);
  const naam = (id: string | null | undefined) => (id === w.a.id ? w.a.naam : id === w.b.id ? w.b.naam : "");
  const persoon = (id: string | null | undefined) => (id ? data.personen[id] ?? (id === w.a.id ? w.a.naam : id === w.b.id ? w.b.naam : "?") : "");

  /* ---------- verzenden ---------- */
  const bezig = useRef(false);
  const verzend = useCallback(async (): Promise<boolean> => {
    if (bezig.current) return false;
    const l = lokRef.current;
    if (!l.vuil) return l.bevestigen ? bevestigNu() : true;
    bezig.current = true;
    setSync("bezig");
    const nr = wijzigingen.current;
    const r = await post("/beurten", { wedstrijd: l.id, versie: l.versie, begint: l.begint, legStarts: l.legStarts, beurten: l.beurten });
    bezig.current = false;
    if (!r) { setSync("fout"); wasOffline.current = true; return false; }
    const d = r.data as BeurtenAntwoord & { fout?: string };
    if (r.status !== 200) {
      setSync("fout");
      setMelding(d.fout ?? "Opslaan is niet gelukt.");
      if (r.status === 403 || r.status === 409) ververs();
      return false;
    }
    if (!d.ok) {
      // afgehandeld of al bevestigd: dit scherm verdwijnt zo; het bericht blijft bovenaan de tablet staan
      (d.reden === "versie" ? setMelding : meld ?? setMelding)(
        d.reden === "versie" ? "De wedstrijdtafel heeft deze wedstrijd aangepast. De stand van de server is overgenomen; controleer de laatste beurten."
          : d.reden === "bevestigd" ? "Deze wedstrijd is al bevestigd."
            : "De wedstrijdtafel heeft deze wedstrijd afgehandeld of verplaatst. De invoer op deze tablet vervalt.",
      );
      wijzigingen.current++;
      setLok(uitServer(d.wedstrijd));
      setSync("ok");
      ververs();
      return false;
    }
    // na een tijd zonder verbinding de admin meteen laten weten dat alles weer binnen is
    setSync("ok");
    scoorStatus.sync = new Date().toISOString();
    if (wasOffline.current) { wasOffline.current = false; setTimeout(ververs, 0); }
    if (wijzigingen.current === nr) {
      lokRef.current = uitServer(d.wedstrijd, lokRef.current);
      setLok(lokRef.current);
      try { localStorage.setItem(OPSLAG + lokRef.current.id, JSON.stringify(lokRef.current)); } catch { /* vol */ }
      return lokRef.current.bevestigen ? bevestigNu() : true;
    }
    // intussen is er weer gegooid: nieuwe versie onthouden en meteen nog eens versturen
    setLok((x) => ({ ...x, versie: d.wedstrijd.versie, open: Math.max(1, wijzigingen.current - nr) }));
    setTimeout(() => { void verzend(); }, 0);
    return false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post, ververs]);

  /** Bevestiging uit de wachtrij versturen. true = bevestigd (of niet meer nodig). */
  const bevestigBezig = useRef(false);
  const bevestigNu = async (): Promise<boolean> => {
    const l = lokRef.current;
    if (!l.bevestigen || bevestigBezig.current) return !l.bevestigen;
    bevestigBezig.current = true;
    try {
      const r = await post("/bevestigen", { wedstrijd: l.id });
      if (!r) { setSync("fout"); wasOffline.current = true; return false; }   // nog steeds geen verbinding: blijft staan
      lokRef.current = { ...lokRef.current, bevestigen: false };
      setLok((x) => ({ ...x, bevestigen: false }));
      // meteen bewaren: het volgende ophalen mag dit niet voor verweesde invoer aanzien
      try { localStorage.setItem(OPSLAG + lokRef.current.id, JSON.stringify(lokRef.current)); } catch { /* vol */ }
      if (r.status !== 200) { (meld ?? setMelding)((r.data as { fout?: string } | null)?.fout ?? "Bevestigen is niet gelukt."); ververs(); return false; }
      setSync("ok");
      ververs();
      return true;
    } finally { bevestigBezig.current = false; }
  };
  const bevestigInWachtrij = () => {
    setLok((x) => ({ ...x, bevestigen: true }));
    lokRef.current = { ...lokRef.current, bevestigen: true };
  };

  useEffect(() => { if (lok.vuil || lok.bevestigen) void verzend(); }, [lok, verzend]);
  useEffect(() => {
    const iv = setInterval(() => { if (lokRef.current.vuil || lokRef.current.bevestigen) void verzend(); }, 5000);
    const online = () => void verzend();
    window.addEventListener("online", online);
    return () => { clearInterval(iv); window.removeEventListener("online", online); };
  }, [verzend]);

  const wijzig = (f: (l: Lokaal) => Lokaal) => {
    wijzigingen.current++;
    setLok((l) => ({ ...f(l), vuil: true, open: (l.open ?? 0) + 1 }));
    setMelding(null);
  };

  /* ---------- acties ---------- */
  const legsVoor = useRef(t.legsTotaal[w.a.id] + t.legsTotaal[w.b.id]);
  useEffect(() => {
    const nu = t.legsTotaal[w.a.id] + t.legsTotaal[w.b.id];
    if (nu > legsVoor.current && !t.klaar) {
      const laatste = [...t.legs].reverse().find((l) => l.winnaar);
      if (laatste?.winnaar) {
        setLegMelding(`Leg voor ${naam(laatste.winnaar)} · ${t.legsGewonnen[w.a.id]}–${t.legsGewonnen[w.b.id]}`);
        navigator.vibrate?.(150);
      }
    }
    legsVoor.current = nu;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);
  useEffect(() => {
    if (!legMelding) return;
    const x = setTimeout(() => setLegMelding(null), 3000);
    return () => clearTimeout(x);
  }, [legMelding]);

  const gooi = (score: number, extra: { darts?: number; dubbel?: number | null } = {}) => {
    const nb = nieuweBeurt(t, score, extra);
    if (!nb) return;
    wijzig((l) => ({ ...l, beurten: [...l.beurten, { id: uuid(), ...nb }] }));
    setInvoer(""); setVraag(null); setFout(null);
  };

  const indienen = (score: number) => {
    setFout(null);
    if (corr) {
      const r = corrigeer(inv, corr.id, score);
      if (typeof r === "string") { setFout(r); return; }
      wijzig((l) => ({ ...l, beurten: r }));
      setCorr(null); setInvoer("");
      return;
    }
    if (!t.aan) return;
    const rest = t.aan.rest[t.aan.deelnemer];
    const o = beoordeel(rest, score, rij.format);
    if (o.fout) { setFout(o.fout); return; }
    if (o.uit) {
      const min = minDarts(rest, rij.format.uit) ?? 3;
      // bij 3 darts nodig en 1 dart op dubbel is er niets te vragen... maar darts op dubbel wél: 1, 2 of 3
      setVraag({ soort: "finish", score, min, darts: min === 3 ? 3 : null });
      return;
    }
    if (vraagDubbel(rest, rij.format)) { setVraag({ soort: "dubbel", score }); return; }
    gooi(score);
  };

  const ok = () => { if (invoer !== "") indienen(Number(invoer)); };
  const toets = (c: string) => {
    setFout(null);
    setInvoer((x) => (x.length >= 3 ? x : (x === "0" ? "" : x) + c));
  };
  const wis = () => { setFout(null); setInvoer((x) => x.slice(0, -1)); };

  const ongedaan = () => {
    setFout(null);
    if (corr) { setCorr(null); setInvoer(""); return; }
    if (invoer) { setInvoer(""); return; }
    const huidig = t.legs[t.legs.length - 1];
    if (huidig && huidig.beurten.length === 0 && huidig.startspelers && lok.legStarts.some((x) => x.set === huidig.set && x.leg === huidig.leg)) {
      wijzig((l) => ({ ...l, legStarts: l.legStarts.filter((x) => !(x.set === huidig.set && x.leg === huidig.leg)) }));
      return;
    }
    if (lok.beurten.some((x) => !x.ongedaan)) { wijzig((l) => ({ ...l, beurten: laatsteOngedaan(l.beurten) })); return; }
    if (lok.legStarts.length) { wijzig((l) => ({ ...l, legStarts: [] })); return; }
    if (lok.begint) wijzig((l) => ({ ...l, begint: null }));
  };

  // stand en wachtrij voor de melding aan de server (de admin ziet ze per bord)
  useEffect(() => {
    scoorStatus.wedstrijd = lok.id;
    scoorStatus.wachtrij = lok.vuil ? Math.max(1, lok.open ?? 1) : 0;
    scoorStatus.bevestigen = !!lok.bevestigen;
    scoorStatus.stand = standTekst(t, w.a.id, w.b.id, rij.format.sets > 1);
  }, [lok, t, w.a.id, w.b.id, rij.format.sets]);
  useEffect(() => () => { scoorStatus.wedstrijd = null; scoorStatus.stand = null; scoorStatus.wachtrij = 0; scoorStatus.bevestigen = false; }, []);

  /* ---------- schermen ---------- */
  const balk = <SyncBalk sync={sync} vuil={lok.vuil} open={lok.open ?? 0} bevestigen={!!lok.bevestigen} melding={melding} sluit={() => setMelding(null)} />;

  if (t.fouten.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        {balk}
        <p className="text-2xl font-bold text-let-op">De invoer klopt niet: {t.fouten[0]}</p>
        <button className="knop text-xl" onClick={ongedaan}>Laatste beurt ongedaan maken</button>
      </div>
    );
  }

  if (t.nodig === "begint") {
    return (
      <div className="flex h-full flex-col overflow-y-auto p-5" data-stap="begint">
        {balk}
        <p className="text-center text-xl font-bold uppercase tracking-wide text-accent" data-ronde>{w.ronde}</p>
        <div className="my-4 flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <Naam d={w.a} personen={data.personen} />
          <span className="text-2xl font-black text-gedempt">tegen</span>
          <Naam d={w.b} personen={data.personen} />
        </div>
        <p className="text-center text-xl text-gedempt" data-format>{formatTekst(rij.format)}</p>
        {tellerKeuze}
        <p className="mt-6 text-center text-2xl font-bold">Wie begint? <span className="font-normal text-gedempt">(na bull-up of keuze)</span></p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {[w.a, w.b].map((p) => (
            <button key={p.id} className="knop-primair min-h-20 text-2xl" data-begint={p.naam}
              onClick={() => wijzig((l) => ({ ...l, begint: p.id }))}>{p.naam}</button>
          ))}
        </div>
      </div>
    );
  }

  if (t.nodig === "startspelers") {
    return <LegStartKeuze t={t} w={w} lok={lok} persoon={persoon} balk={balk} ongedaan={ongedaan}
      kies={(sp) => {
        const huidig = t.legs[t.legs.length - 1];
        wijzig((l) => ({ ...l, legStarts: [...l.legStarts.filter((x) => !(x.set === huidig.set && x.leg === huidig.leg)), { set: huidig.set, leg: huidig.leg, startspelers: sp }] }));
      }} />;
  }

  if (t.klaar) {
    return <Samenvatting t={t} w={w} rij={rij} persoon={persoon} balk={balk} ongedaan={ongedaan} verzend={verzend}
      wacht={!!lok.bevestigen} inWachtrij={bevestigInWachtrij} />;
  }

  const aan = t.aan!;
  const rest = aan.rest[aan.deelnemer];
  const voorbeeld = invoer !== "" && !corr ? beoordeel(rest, Number(invoer), rij.format) : null;
  const huidigeLeg = t.legs[t.legs.length - 1];
  const zetten = rij.format.sets > 1;

  return (
    <div className="relative flex h-full flex-col gap-2 p-2 landscape:grid landscape:grid-cols-2 landscape:gap-3" data-scherm="scoren" data-sleutel={w.sleutel}>
      <div className="flex min-h-0 flex-col gap-2">
        {balk}
        <div className="flex items-center justify-between gap-2 px-1 text-sm text-gedempt">
          <span className="truncate" data-ronde>{w.ronde}</span>
          <span className="shrink-0">{zetten ? `Set ${aan.set} · ` : ""}Leg {aan.leg} · {formatTekst(rij.format).split(" · ").slice(0, -1).join(" · ")}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[w.a, w.b].map((p) => (
            <Paneel key={p.id} p={p} actief={aan.deelnemer === p.id} rest={aan.rest[p.id]}
              legs={t.legsGewonnen[p.id]} sets={zetten ? t.setsGewonnen[p.id] : null}
              gem={t.stats[p.id]?.gemiddelde ?? 0} darts={huidigeLeg?.darts[p.id] ?? 0}
              gooier={p.leden.length === 2 ? (aan.deelnemer === p.id ? persoon(aan.persoon) : null) : undefined}
              advies={aan.deelnemer === p.id ? aan.advies : null} />
          ))}
        </div>
        <Scoreblad leg={huidigeLeg} w={w} corr={corr} kies={(b) => { setCorr(b); setInvoer(""); setFout(null); }} />
        <p className="px-1 text-sm text-gedempt" data-teller-regel>
          Teller: <b className="text-tekst">{rij.teller_persoon ? persoon(rij.teller_persoon) : w.teller?.naam ?? "zelf regelen"}</b>
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div className={`flex min-h-20 items-center justify-between rounded-xl border-2 px-4 ${corr ? "border-let-op" : "border-rand"} bg-vlak`} data-invoer>
          <span className="text-base text-gedempt">
            {corr ? <>Corrigeer <b className="text-tekst">{persoon(corr.persoon) || naam(corr.deelnemer)}</b> (was {corr.score})</> : <>Score <b className="text-tekst">{aan.persoon ? persoon(aan.persoon) : naam(aan.deelnemer)}</b></>}
          </span>
          <span className="text-5xl font-black tabular-nums" data-getypt>{invoer || (corr ? "" : "")}</span>
          <span className={`min-w-24 text-right text-lg font-bold ${voorbeeld?.fout ? "text-gevaar" : voorbeeld?.bust ? "text-gevaar" : voorbeeld?.uit ? "text-accent" : "text-gedempt"}`} data-voorbeeld>
            {voorbeeld?.fout ? "Kan niet" : voorbeeld?.bust ? "Bust" : voorbeeld?.uit ? "Uit!" : invoer ? `rest ${rest - Number(invoer)}` : ""}
          </span>
        </div>
        {fout && <p className="rounded-lg bg-[#3a1416] p-2 text-center font-semibold text-[#ffb4b6]" role="alert" data-invoerfout>{fout}</p>}
        <div className="grid grid-cols-5 gap-2" data-snelknoppen>
          {SNEL.map((s) => (
            <button key={s} className="knop min-h-14 px-0 text-2xl font-bold" onClick={() => indienen(s)} data-snel={s}>{s}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" data-numpad>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((c) => (
            <button key={c} className="knop min-h-[clamp(3.25rem,6.5vh,5rem)] text-4xl font-bold" onClick={() => toets(c)} data-toets={c}>{c}</button>
          ))}
          <button className="knop min-h-[clamp(3.25rem,6.5vh,5rem)] text-2xl" onClick={wis} aria-label="Wissen" data-toets="wis">⌫</button>
          <button className="knop min-h-[clamp(3.25rem,6.5vh,5rem)] text-4xl font-bold" onClick={() => toets("0")} data-toets="0">0</button>
          <button className="knop-primair min-h-[clamp(3.25rem,6.5vh,5rem)] text-3xl font-black" onClick={ok} disabled={invoer === ""} data-toets="ok">OK</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="knop min-h-12 text-lg" onClick={ongedaan} data-ongedaan>↶ {corr ? "Stop corrigeren" : invoer ? "Wissen" : "Ongedaan maken"}</button>
          <button className="knop min-h-12 text-lg" onClick={() => { const b = huidigeLeg?.beurten.at(-1); if (b) { setCorr(b); setInvoer(""); } }} disabled={!huidigeLeg?.beurten.length} data-corrigeer>✎ Corrigeren</button>
        </div>
      </div>

      {legMelding && (
        <div className="pointer-events-none absolute inset-x-4 top-1/3 rounded-2xl bg-accent p-6 text-center text-4xl font-black text-black shadow-2xl" data-legmelding>{legMelding}</div>
      )}
      {vraag && <VraagVenster vraag={vraag} sluit={() => setVraag(null)} gooi={gooi} zetDarts={(d) => setVraag((v) => (v && v.soort === "finish" ? { ...v, darts: d } : v))} />}
    </div>
  );
}

/* ---------------- onderdelen ---------------- */

function Naam({ d, personen }: { d: BordDeelnemer; personen: Record<string, string> }) {
  const leden = d.leden.length === 2 ? d.leden.map((id) => personen[id]).filter(Boolean) : [];
  const metTeam = leden.length === 2 && d.naam !== leden.join(" & ");
  return (
    <div data-deelnemer={d.naam}>
      <p className="break-words text-[clamp(2.25rem,8vw,5rem)] font-black leading-tight">{d.naam}</p>
      {metTeam && <p className="text-xl text-gedempt">{leden.join(" & ")}</p>}
    </div>
  );
}

function Paneel({ p, actief, rest, legs, sets, gem, darts, gooier, advies }: {
  p: BordDeelnemer; actief: boolean; rest: number; legs: number; sets: number | null; gem: number; darts: number; gooier?: string | null; advies: string | null;
}) {
  return (
    <section className={`flex flex-col rounded-2xl border-4 p-3 ${actief ? "border-accent bg-[#0f2a1c]" : "border-transparent bg-vlak"}`} data-paneel={p.naam} data-actief={actief ? "ja" : "nee"}>
      <p className="truncate text-xl font-bold">{p.naam}</p>
      {gooier !== undefined && <p className="min-h-9 truncate text-3xl font-black text-accent" data-gooier={gooier ? "" : undefined}>{gooier ?? ""}</p>}
      <p className="text-center text-[clamp(3.5rem,11vw,7rem)] font-black leading-none tabular-nums" data-rest>{rest}</p>
      <p className="mt-1 min-h-7 text-center text-lg font-bold text-let-op" data-advies>{advies ?? ""}</p>
      <div className="mt-1 flex justify-between text-sm text-gedempt">
        <span>{sets != null ? <>Sets <b className="text-tekst">{sets}</b> · </> : null}Legs <b className="text-tekst" data-legs>{legs}</b></span>
        <span>gem. <b className="text-tekst">{gem.toFixed(1)}</b> · {darts} darts</span>
      </div>
    </section>
  );
}

function Scoreblad({ leg, w, corr, kies }: { leg: X01Toestand["legs"][number] | undefined; w: BordWedstrijd; corr: BeurtUitkomst | null; kies: (b: BeurtUitkomst) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }); }, [leg?.beurten.length]);
  const rijen: { a?: BeurtUitkomst; b?: BeurtUitkomst }[] = [];
  for (const b of leg?.beurten ?? []) {
    const kant = b.deelnemer === w.a.id ? "a" : "b";
    const r = rijen.find((x) => !x[kant]) ?? (rijen.push({}), rijen[rijen.length - 1]);
    r[kant] = b;
  }
  const cel = (b?: BeurtUitkomst) => b ? (
    <button className={`flex w-full items-center justify-between rounded-md px-2 py-0.5 text-left ${corr?.id === b.id ? "bg-[#3a2d10]" : "hover:bg-vlak2"}`} onClick={() => kies(b)} data-beurt={b.score}>
      <span className={`font-bold tabular-nums ${b.bust ? "text-gevaar line-through" : b.score >= 100 ? "text-accent" : ""}`}>{b.score}</span>
      <span className="tabular-nums text-gedempt">{b.restNa}</span>
    </button>
  ) : <span />;
  return (
    <div ref={ref} className="min-h-24 flex-1 overflow-y-auto rounded-xl bg-vlak p-2 text-lg" data-scoreblad>
      {rijen.length === 0 ? <p className="py-2 text-center text-gedempt">Nog geen beurten in deze leg. Tik later op een beurt om die te corrigeren.</p> : (
        <div className="grid grid-cols-[1fr_1fr] gap-x-4">
          {rijen.map((r, i) => <div key={i} className="contents">{cel(r.a)}{cel(r.b)}</div>)}
        </div>
      )}
    </div>
  );
}

function VraagVenster({ vraag, sluit, gooi, zetDarts }: {
  vraag: Vraag; sluit: () => void; gooi: (score: number, extra: { darts?: number; dubbel?: number | null }) => void; zetDarts: (d: number) => void;
}) {
  const knop = "knop min-h-20 flex-1 text-4xl font-black";
  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/70 p-4 landscape:items-center" data-vraag={vraag.soort}>
      <div className="w-full max-w-xl rounded-2xl border border-rand bg-vlak2 p-5 shadow-2xl">
        {vraag.soort === "dubbel" ? (
          <>
            <p className="text-center text-2xl font-bold">{vraag.score} gegooid · <span className="text-let-op">hoeveel darts op de dubbel?</span></p>
            <div className="mt-4 flex gap-3">
              {[0, 1, 2, 3].map((n) => <button key={n} className={knop} onClick={() => gooi(vraag.score, { dubbel: n })} data-dubbel={n}>{n}</button>)}
            </div>
          </>
        ) : vraag.darts == null ? (
          <>
            <p className="text-center text-3xl font-black text-accent">Uitgegooid! {vraag.score}</p>
            <p className="mt-1 text-center text-xl">Met hoeveel darts?</p>
            <div className="mt-4 flex gap-3">
              {[1, 2, 3].map((n) => <button key={n} className={knop} disabled={n < vraag.min} onClick={() => (n === 1 ? gooi(vraag.score, { darts: 1, dubbel: 1 }) : zetDarts(n))} data-darts={n}>{n}</button>)}
            </div>
          </>
        ) : (
          <>
            <p className="text-center text-3xl font-black text-accent">Uitgegooid! {vraag.score} in {vraag.darts} darts</p>
            <p className="mt-1 text-center text-xl">Hoeveel darts op de dubbel (inclusief de laatste)?</p>
            <div className="mt-4 flex gap-3">
              {Array.from({ length: vraag.darts }, (_, i) => i + 1).map((n) => (
                <button key={n} className={knop} onClick={() => gooi(vraag.score, { darts: vraag.darts as number, dubbel: n })} data-dubbel={n}>{n}</button>
              ))}
            </div>
          </>
        )}
        <button className="knop mt-4 w-full" onClick={sluit}>Terug</button>
      </div>
    </div>
  );
}

function LegStartKeuze({ t, w, lok, persoon, balk, kies, ongedaan }: {
  t: X01Toestand; w: BordWedstrijd; lok: Lokaal; persoon: (id: string) => string; balk: React.ReactNode;
  kies: (sp: Record<string, string>) => void; ongedaan: () => void;
}) {
  const huidig = t.legs[t.legs.length - 1];
  const vorige = lok.legStarts.at(-1)?.startspelers ?? {};      // de tablet onthoudt de vorige keuze
  const [keuze, setKeuze] = useState<Record<string, string>>(() => ({ ...vorige }));
  const volgorde = huidig.begint === w.a.id ? [w.a, w.b] : [w.b, w.a];
  const klaar = volgorde.every((p) => keuze[p.id] && p.leden.includes(keuze[p.id]));
  return (
    <div className="flex h-full flex-col overflow-y-auto p-5" data-scherm="legstart" data-sleutel={w.sleutel}>
      {balk}
      <p className="text-center text-3xl font-black">{huidig.set > 1 ? `Set ${huidig.set} · ` : ""}Leg {huidig.leg}</p>
      <p className="mt-1 text-center text-xl text-gedempt"><b className="text-tekst">{volgorde[0].naam}</b> begint. Wie gooit er bij elk koppel als eerste?</p>
      <div className="mt-6 flex flex-1 flex-col justify-center gap-6">
        {volgorde.map((p) => (
          <div key={p.id} data-startkeuze={p.naam}>
            <p className="mb-2 text-2xl font-bold">{p.naam}</p>
            <div className="grid grid-cols-2 gap-3">
              {p.leden.map((id) => (
                <button key={id} className={`${keuze[p.id] === id ? "knop-primair" : "knop"} min-h-20 text-2xl`} aria-pressed={keuze[p.id] === id}
                  onClick={() => setKeuze((k) => ({ ...k, [p.id]: id }))} data-startspeler={persoon(id)}>{persoon(id)}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {klaar && (
        <p className="mt-4 text-center text-lg text-gedempt" data-werpvolgorde>
          Werpvolgorde: {[0, 1].flatMap((ronde) => volgorde.map((p) => {
            const eerste = keuze[p.id];
            return persoon(ronde === 0 ? eerste : (p.leden.find((x) => x !== eerste) as string));
          })).join(" → ")} …
        </p>
      )}
      <div className="mt-4 grid grid-cols-[1fr_2fr] gap-3">
        <button className="knop min-h-16 text-lg" onClick={ongedaan}>↶ Terug</button>
        <button className="knop-primair min-h-16 text-2xl font-black" disabled={!klaar} onClick={() => kies(keuze)} data-start-leg>Start leg</button>
      </div>
    </div>
  );
}

function Samenvatting({ t, w, rij, persoon, balk, ongedaan, verzend, wacht, inWachtrij }: {
  t: X01Toestand; w: BordWedstrijd; rij: BordWedstrijdRij; persoon: (id: string) => string; balk: React.ReactNode;
  ongedaan: () => void; verzend: () => Promise<boolean>; wacht: boolean; inWachtrij: () => void;
}) {
  const [bezig, setBezig] = useState(false);
  const [klaar, setKlaar] = useState(rij.status === "bevestigd");
  // draait de wedstrijdtafel de uitslag terug, dan kan hier opnieuw bevestigd worden
  useEffect(() => { setKlaar(rij.status === "bevestigd"); }, [rij.status]);
  const [fout, setFout] = useState<string | null>(null);
  const winnaar = t.winnaar === w.a.id ? w.a : w.b;
  const verliezer = t.winnaar === w.a.id ? w.b : w.a;
  const zetten = rij.format.sets > 1;
  const stand = zetten ? `${t.setsGewonnen[winnaar.id]}–${t.setsGewonnen[verliezer.id]} in sets` : `${t.legsTotaal[winnaar.id]}–${t.legsTotaal[verliezer.id]}`;
  // Bevestigen gaat via de wachtrij: eerst de laatste beurten, dan de uitslag. Zonder verbinding blijft het staan
  // en gaat het vanzelf zodra er weer verbinding is (fouten van de server komen in de balk bovenaan).
  const bevestig = async () => {
    setBezig(true); setFout(null);
    inWachtrij();
    try {
      if (await verzend()) setKlaar(true);
    } finally { setBezig(false); }
  };
  const rijStat = (id: string, label: string) => {
    const s = t.stats[id];
    return (
      <tr key={id} className="border-t border-rand">
        <td className="py-1 pr-2 font-semibold">{label}</td>
        <td className="text-right tabular-nums">{s?.gemiddelde.toFixed(1)}</td>
        <td className="text-right tabular-nums">{s?.n180 ?? 0}</td>
        <td className="text-right tabular-nums">{s?.hoogsteFinish ?? "–"}</td>
        <td className="text-right tabular-nums">{s && s.dartsOpDubbel ? Math.round((s.checkouts / s.dartsOpDubbel) * 100) + "%" : "–"}</td>
      </tr>
    );
  };
  return (
    <div className="flex h-full flex-col overflow-y-auto p-5" data-scherm="samenvatting" data-sleutel={w.sleutel}>
      {balk}
      <p className="text-center text-xl font-bold uppercase tracking-wide text-accent">{w.ronde}</p>
      <p className="mt-3 text-center text-[clamp(2.5rem,8vw,5rem)] font-black leading-tight" data-winnaar={winnaar.naam}>{winnaar.naam}</p>
      <p className="text-center text-3xl">wint <b data-uitslag>{stand}</b> van {verliezer.naam}</p>
      <table className="mx-auto mt-6 w-full max-w-xl text-lg">
        <thead><tr className="text-sm text-gedempt"><th className="text-left">Speler</th><th className="text-right">Gem.</th><th className="text-right">180</th><th className="text-right">Hoogste uit</th><th className="text-right">Uitgooi-%</th></tr></thead>
        <tbody>
          {[w.a, w.b].flatMap((p) => p.leden.length === 2
            ? [rijStat(p.id, p.naam), ...p.leden.map((l) => rijStat(l, "· " + persoon(l)))]
            : [rijStat(p.id, p.naam)])}
        </tbody>
      </table>
      <ol className="mx-auto mt-4 w-full max-w-xl space-y-1 text-gedempt">
        {t.legs.map((l) => (
          <li key={l.set + ":" + l.leg} className="flex justify-between">
            <span>{zetten ? `Set ${l.set}, leg ${l.leg}` : `Leg ${l.leg}`}</span>
            <span><b className="text-tekst">{l.winnaar === w.a.id ? w.a.naam : w.b.naam}</b> in {l.winnaar ? l.darts[l.winnaar] : "–"} darts</span>
          </li>
        ))}
      </ol>
      {fout && <p className="mt-4 rounded-lg bg-[#3a1416] p-3 text-center font-semibold text-[#ffb4b6]" role="alert">{fout}</p>}
      <div className="mt-auto pt-6">
        {klaar ? null : wacht && !bezig ? (
          <p className="rounded-xl bg-[#3a2d10] p-4 text-center text-xl font-bold text-[#ffd58a]" data-bevestig-wacht>
            Uitslag wordt verzonden zodra er verbinding is. Laat de tablet aan staan.
          </p>
        ) : null}
        {klaar ? (
          <p className="rounded-xl bg-[#0f2f1d] p-4 text-center text-2xl font-bold text-accent" data-bevestigd>Uitslag verzonden ✓ – de volgende wedstrijd komt vanzelf.</p>
        ) : (
          <div className="grid grid-cols-[1fr_2fr] gap-3">
            <button className="knop min-h-16 text-lg" onClick={ongedaan} disabled={bezig} data-ongedaan>↶ Laatste beurt ongedaan</button>
            <button className="knop-primair min-h-16 text-2xl font-black" onClick={() => void bevestig()} disabled={bezig} data-bevestig>{bezig ? "Bezig…" : "Uitslag bevestigen"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Korte stand voor de admin: "Leg 2 · 121–60", "Set 1, leg 3 · 40–170" of "Uitgespeeld · 3–1". */
function standTekst(t: X01Toestand, a: string, b: string, zetten: boolean): string | null {
  if (t.fouten.length) return null;
  const tel = (r: Record<string, number>) => `${r[a] ?? 0}–${r[b] ?? 0}`;
  if (t.klaar) return `Uitgespeeld · ${zetten ? tel(t.setsGewonnen) + " in sets" : tel(t.legsTotaal)}`;
  const leg = t.legs[t.legs.length - 1];
  if (!leg) return "Nog niet begonnen";
  const legs = zetten ? `sets ${tel(t.setsGewonnen)}, legs ${tel(t.legsGewonnen)}` : `legs ${tel(t.legsGewonnen)}`;
  const rest = t.aan ? ` · ${t.aan.rest[a]}–${t.aan.rest[b]}` : "";
  return `${zetten ? `Set ${leg.set}, leg ${leg.leg}` : `Leg ${leg.leg}`}${rest} (${legs})`;
}

function SyncBalk({ sync, vuil, open, bevestigen, melding, sluit }: {
  sync: "ok" | "bezig" | "fout"; vuil: boolean; open: number; bevestigen: boolean; melding: string | null; sluit: () => void;
}) {
  const n = Math.max(1, open);
  return (
    <>
      {melding && (
        <button className="mb-2 w-full rounded-lg bg-[#3a2d10] p-3 text-left font-semibold text-[#ffd58a]" onClick={sluit} role="alert" data-syncmelding>
          {melding} <span className="text-sm font-normal">(tik om te sluiten)</span>
        </button>
      )}
      {vuil && sync === "fout" && (
        <p className="mb-2 rounded-lg bg-[#3a1416] px-3 py-1 text-center text-sm font-semibold text-[#ffb4b6]" data-sync="fout" data-wachtrij={n}>
          Geen verbinding: {n === 1 ? "1 wijziging" : `${n} wijzigingen`} nog niet verzonden{bevestigen ? " (plus de uitslag)" : ""}.
          De tablet probeert het steeds opnieuw – gewoon doorgaan met scoren.
        </p>
      )}
    </>
  );
}
