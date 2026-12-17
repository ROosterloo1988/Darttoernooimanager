"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as D from "@dart/logica";
import {
  bordenNu, isLegeStand, schermInstellingen, sponsorschermNa, wachtOp, paginaDuur, schemaRondes, schermPaginas, wachtPositie, wachtrij,
  wedstrijdenInDeel, winnaarsOverzicht, type Pagina, type SchermInstellingen,
} from "@dart/logica/scherm";
import { bordBijwerken, bordenUit, ledenUitStand, rondeLabel, type LiveBord, type LiveWedstrijd } from "@dart/logica/live";
import { deelnemerSterkte } from "@dart/logica/poulestand";
import { browserClient } from "@/lib/supabase/client";
import { BordKaart } from "@/components/live/bordkaart";
import { datumLang } from "@/lib/tijd";
import { logoUrl } from "@/lib/logo";
import "./scherm.css";

export type SchermSponsor = { id: string; naam: string; logo: string; hoofdsponsor: boolean };
export type SchermData = {
  naam: string; datum: string; locatie: string; status: string; organisatie: string; logo?: string | null;
  scherm: Partial<SchermInstellingen>; sponsoren?: SchermSponsor[];
  aanwezig: number; type?: "enkel" | "koppels"; versie: number; stand: D.Stand | Record<string, never>;
  borden?: LiveWedstrijd[]; personen?: Record<string, string>; livecode?: string | null;   // v2 fase 8
};

type Props = { code: string; begin: SchermData; vast: string | null; voorbeeld: boolean };

/** Vaste pagina via ?pagina=wr|vr|nu|poules|winnaars (bijv. voor een tweede scherm). */
function pastBijVast(p: Pagina, vast: string): boolean {
  if (vast === "wr") return p.soort === "schema" && p.key === "W";
  if (vast === "vr") return p.soort === "schema" && p.key === "L";
  if (vast === "schema") return p.soort === "schema";
  return p.soort === vast;
}

export function Publieksscherm({ code, begin, vast, voorbeeld }: Props) {
  const [data, setData] = useState<SchermData>(begin);
  const [verdwenen, setVerdwenen] = useState(false);
  const [live, setLive] = useState(false);
  const [bijgewerkt, setBijgewerkt] = useState(() => Date.now());
  const [online, setOnline] = useState(true);

  /* ---------- gegevens: realtime-seintje + terugval op peilen ---------- */
  const bezig = useRef<Promise<void> | null>(null);
  const nogmaals = useRef(false);
  const [borden, setBorden] = useState<LiveBord[]>(() => bordenUit(begin.borden, ledenUitStand(isLegeStand(begin.stand) ? null : (begin.stand as D.Stand))));
  const ophalen = useCallback(async () => {
    if (bezig.current) { nogmaals.current = true; return bezig.current; }
    const run = (async () => {
      do {
        nogmaals.current = false;
        const { data: d, error } = await browserClient().rpc("scherm_ophalen", { p_code: code });
        if (error) { setOnline(false); break; }
        setOnline(true);
        if (!d) { setVerdwenen(true); break; }
        const nieuw = d as SchermData;
        setData(nieuw);
        setBorden(bordenUit(nieuw.borden, ledenUitStand(isLegeStand(nieuw.stand) ? null : (nieuw.stand as D.Stand))));
        setBijgewerkt(Date.now());
      } while (nogmaals.current);
    })();
    bezig.current = run;
    try { await run; } finally { bezig.current = null; }
  }, [code]);

  useEffect(() => {
    const sb = browserClient();
    const kanaal = sb.channel("scherm:" + code)
      .on("broadcast", { event: "wijziging" }, () => { void ophalen(); })
      // v2 fase 8: stand van één bord (gebundeld, ~1 per seconde per bord): direct verwerken, niet ophalen
      .on("broadcast", { event: "bord" }, ({ payload }) => {
        const b = payload as LiveBord;
        if (b?.id) setBorden((l) => bordBijwerken(l, b));
      })
      .subscribe((s) => {
        setLive(s === "SUBSCRIBED");
        if (s === "SUBSCRIBED") void ophalen(); // na (her)verbinden niets missen
      });
    const peil = setInterval(() => { void ophalen(); }, 30000);
    const zichtbaar = () => { if (document.visibilityState === "visible") void ophalen(); };
    const weerOnline = () => { void ophalen(); };
    document.addEventListener("visibilitychange", zichtbaar);
    window.addEventListener("online", weerOnline);
    return () => {
      clearInterval(peil);
      document.removeEventListener("visibilitychange", zichtbaar);
      window.removeEventListener("online", weerOnline);
      void sb.removeChannel(kanaal);
    };
  }, [code, ophalen]);

  /* ---------- pagina's en automatisch wisselen ---------- */
  const inst = schermInstellingen(data.scherm);
  const sponsoren = data.sponsoren ?? [];
  const hoofdsponsor = sponsoren.find((x) => x.hoofdsponsor) ?? null;
  const metSponsorscherm = !vast && inst.sponsorscherm && sponsoren.length > 0;
  const st = useMemo(() => (isLegeStand(data.stand) ? null : D.normaliseer(structuredClone(data.stand as D.Stand))), [data.stand]);
  const alle = schermPaginas(data.status, st, inst, borden.length);
  const gefilterd = vast ? alle.filter((p) => pastBijVast(p, vast)) : alle;
  const paginas = gefilterd.length ? gefilterd : alle;
  const ids = paginas.map((p) => p.id).join(",");

  // ronde: elke wissel (voor de voortgangsbalk); wissel: alleen wissels tussen gewone pagina's (voor het sponsorscherm)
  const [keuze, setKeuze] = useState<{ id: string; ronde: number; wissel: number; sponsor: boolean }>({ id: paginas[0].id, ronde: 0, wissel: 0, sponsor: false });
  const huidig = paginas.find((p) => p.id === keuze.id) ?? paginas[0];
  const opSponsorscherm = keuze.sponsor && metSponsorscherm;
  const duur = opSponsorscherm ? inst.sponsorscherm_duur : paginaDuur(huidig, inst);
  const roteert = paginas.length > 1 || metSponsorscherm;
  const aantalSponsoren = sponsoren.length;
  useEffect(() => {
    if (!roteert) return;
    const t = setTimeout(() => {
      setKeuze((v) => {
        // na het sponsorscherm komt de pagina die al klaarstond
        if (v.sponsor) return { ...v, ronde: v.ronde + 1, sponsor: false };
        const lijst = ids.split(",");
        const volgende = lijst[(lijst.indexOf(huidig.id) + 1) % lijst.length];
        const wissel = v.wissel + 1;
        return { id: volgende, ronde: v.ronde + 1, wissel, sponsor: !vast && sponsorschermNa(wissel, inst, aantalSponsoren) };
      });
    }, duur * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [huidig.id, keuze.ronde, ids, duur, roteert]);

  /* ---------- klok, scherm aan houden, muis verbergen ---------- */
  const [nu, setNu] = useState<number | null>(null);
  useEffect(() => {
    const tik = () => setNu(Date.now());
    tik();
    const t = setInterval(tik, 10000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (voorbeeld) return;
    let slot: { release: () => Promise<void> } | null = null;
    const vraag = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && document.visibilityState === "visible") slot = await wl.request("screen");
      } catch { /* niet ondersteund of geweigerd */ }
    };
    void vraag();
    document.addEventListener("visibilitychange", vraag);
    return () => { document.removeEventListener("visibilitychange", vraag); void slot?.release().catch(() => {}); };
  }, [voorbeeld]);
  const [stil, setStil] = useState(false);
  useEffect(() => {
    if (voorbeeld) return;
    let t: ReturnType<typeof setTimeout>;
    const beweeg = () => { setStil(false); clearTimeout(t); t = setTimeout(() => setStil(true), 3000); };
    beweeg();
    window.addEventListener("pointermove", beweeg);
    window.addEventListener("pointerdown", beweeg);
    return () => { clearTimeout(t); window.removeEventListener("pointermove", beweeg); window.removeEventListener("pointerdown", beweeg); };
  }, [voorbeeld]);

  const klok = nu == null ? "" : new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }).format(nu);
  const laatst = new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }).format(bijgewerkt);

  if (verdwenen) {
    return (
      <div className="ps"><div className="ps-midden"><div>
        <h1 className="ps-groot">Dit publieksscherm is niet meer beschikbaar</h1>
        <p className="ps-sub">De schermlink is vernieuwd. Open de nieuwe link van de organisator.</p>
      </div></div></div>
    );
  }

  return (
    <div className={"ps" + (stil ? " ps-stil" : "")} data-pagina={opSponsorscherm ? "sponsoren" : huidig.id} data-versie={data.versie} data-live={live ? "1" : "0"}
      data-thema={inst.thema} style={{ "--ps-accent": inst.accent } as React.CSSProperties}>
      <header className="ps-kop">
        <div className="ps-kop-links">
          {data.logo && (
            <span className="ps-logo-tegel ps-orglogo" data-organisatielogo>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl(data.logo)!} alt={data.organisatie} />
            </span>
          )}
          <h1 className="ps-naam" data-toernooinaam>{data.naam}</h1>
          {hoofdsponsor && (
            <span className="ps-hoofdsponsor" data-hoofdsponsor={hoofdsponsor.naam}>
              <small>Hoofdsponsor</small>
              <span className="ps-logo-tegel">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(hoofdsponsor.logo)!} alt={hoofdsponsor.naam} />
              </span>
            </span>
          )}
        </div>
        <div className="ps-info">
          {data.organisatie && <span>{data.organisatie}</span>}
          <span className="ps-klok">{klok}</span>
          <span className={"ps-live" + (live && online ? " aan" : "")} title={live && online ? "Live" : "Geen live verbinding"} />
          {inst.flightboard_logo && (
            <span className="ps-merk" data-flightboard>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/merk/flightboard-icoon.svg" alt="" />Flightboard
            </span>
          )}
        </div>
      </header>
      <div className="ps-titelbalk">
        {opSponsorscherm
          ? <h2 className="ps-titel" data-titel>Met dank aan onze sponsoren</h2>
          : <h2 className={"ps-titel" + (huidig.soort === "schema" ? " ps-titel-" + huidig.key : "")} data-titel>{huidig.titel}</h2>}
        {paginas.length > 1 && (
          <div className="ps-stippen" aria-hidden>
            {paginas.map((p) => <i key={p.id} className={p.id === huidig.id && !opSponsorscherm ? "aan" : ""} />)}
          </div>
        )}
      </div>
      <main className="ps-inhoud">
        {opSponsorscherm ? <Passend max={1}><Sponsorscherm sponsoren={sponsoren} /></Passend> : <Inhoud pagina={huidig} data={data} st={st} borden={borden} />}
      </main>
      {inst.sponsorbalk && sponsoren.length > 0 && <Sponsorbalk sponsoren={sponsoren} stijl={inst.sponsorbalk_stijl} />}
      {!online && <div className="ps-storing">Geen verbinding – laatst bijgewerkt om {laatst}</div>}
      {roteert && (
        <div className="ps-voortgang" aria-hidden><i key={huidig.id + ":" + keuze.ronde} style={{ animationDuration: duur + "s" }} /></div>
      )}
      {!voorbeeld && <VolledigKnop />}
    </div>
  );
}

function VolledigKnop() {
  const [vol, setVol] = useState(true);
  useEffect(() => {
    const zet = () => setVol(!!document.fullscreenElement);
    zet();
    document.addEventListener("fullscreenchange", zet);
    return () => document.removeEventListener("fullscreenchange", zet);
  }, []);
  if (vol) return null;
  return (
    <button type="button" className="ps-volknop" onClick={() => { void document.documentElement.requestFullscreen?.().catch(() => {}); }}>
      ⛶ Schermvullend
    </button>
  );
}

/* ---------- inhoud per pagina ---------- */
function Inhoud({ pagina, data, st, borden }: { pagina: Pagina; data: SchermData; st: D.Stand | null; borden: LiveBord[] }) {
  switch (pagina.soort) {
    case "welkom": return <Welkom data={data} />;
    case "indeling": return <Indeling st={st!} />;
    case "poules": return <Passend><Poules st={st!} lijst={pagina.poules} /></Passend>;
    case "schema": return <Passend max={1.8}><SchemaBlad st={st!} k={pagina.key} start={pagina.start} deel={pagina.deel} delen={pagina.delen} /></Passend>;
    case "nu": return <Passend max={1.6}><NuEnStraks st={st!} /></Passend>;
    case "winnaars": return <Passend max={2}><Winnaars st={st!} /></Passend>;
    case "live": return <Passend max={1.8}><LiveBorden st={st} data={data} borden={borden} /></Passend>;
  }
}

/** Schaalt de inhoud zodat die precies op het scherm past (grote schema's kleiner, kleine groter). */
function Passend({ children, max = 1.5 }: { children: React.ReactNode; max?: number }) {
  const buiten = useRef<HTMLDivElement>(null);
  const binnen = useRef<HTMLDivElement>(null);
  const [schaal, setSchaal] = useState(1);
  useLayoutEffect(() => {
    const b = buiten.current, i = binnen.current;
    if (!b || !i) return;
    const meet = () => {
      const s = Math.min(b.clientWidth / Math.max(1, i.offsetWidth), b.clientHeight / Math.max(1, i.offsetHeight), max);
      setSchaal((oud) => (Math.abs(oud - s) > 0.005 ? s : oud));
    };
    meet();
    const ro = new ResizeObserver(meet);
    ro.observe(b); ro.observe(i);
    return () => ro.disconnect();
  }, [max]);
  return (
    <div ref={buiten} className="ps-passend">
      <div ref={binnen} className="ps-passend-binnen" style={{ transform: `translate(-50%, -50%) scale(${schaal})` }}>{children}</div>
    </div>
  );
}

function Welkom({ data }: { data: SchermData }) {
  const afgelopen = data.status === "afgerond";
  return (
    <div className="ps-midden" data-welkom>
      <div>
        <p className="ps-sub">{afgelopen ? "Dit toernooi is afgelopen" : "Welkom bij"}</p>
        <p className="ps-groot">{data.naam}</p>
        <p className="ps-sub" style={{ textTransform: "capitalize" }}>{datumLang(data.datum)}{data.locatie ? " · " + data.locatie : ""}</p>
        {!afgelopen && (
          <>
            <p className="ps-melding">Het toernooi begint binnenkort</p>
            {data.aanwezig > 0 && <p className="ps-sub" data-aanwezig-teller>{data.aanwezig} {data.type === "koppels" ? (data.aanwezig === 1 ? "koppel" : "koppels") : data.aanwezig === 1 ? "speler" : "spelers"} aanwezig</p>}
          </>
        )}
      </div>
    </div>
  );
}

function Indeling({ st }: { st: D.Stand }) {
  const namen = st.players.map((p) => p.name).sort((a, b) => a.localeCompare(b, "nl"));
  return (
    <div className="ps-midden">
      <div style={{ width: "100%" }}>
        <p className="ps-melding">De poule-indeling wordt gemaakt…</p>
        <p className="ps-sub">{namen.length} {st.players.some((p) => (p.leden?.length ?? 0) > 0) ? "koppels" : "deelnemers"}</p>
        <ul className="ps-namen">{namen.map((n, i) => <li key={i}>{n}</li>)}</ul>
      </div>
    </div>
  );
}

function Poules({ st, lijst }: { st: D.Stand; lijst: number[] }) {
  const s = st.settings, naam = (id: string) => D.spelerNaam(st, id);
  const klaar = st.pools.filter(D.pouleAf).length;
  const kolommen = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(lijst.length * 1.6))));
  // v2: per poulegrootte; met aanvullen (als alle poules klaar zijn) precies wie waarheen gaat
  const dg = klaar === st.pools.length && s.aanvullen ? D.doorgang(st, deelnemerSterkte(st.pools)) : null;
  const doorgang = (pid: string, plek: number, grootte: number) => {
    if (dg) return dg.W.some((d) => d.pid === pid) ? "WR" : dg.kiezen?.kandidaten.some((d) => d.pid === pid) ? "?" : dg.L.some((d) => d.pid === pid) ? "VR" : "";
    const w = D.wVoor(grootte, s.wCount, s);
    return plek <= w ? "WR" : s.lCount < 0 || plek <= w + s.lCount ? "VR" : "";
  };
  return (
    <div className="ps-poules-wrap">
      <p className="ps-samenvatting" data-poules-klaar={klaar}>
        {klaar === st.pools.length ? "Alle poules zijn klaar – het knock-outschema volgt" : `${klaar} van ${st.pools.length} poules klaar`}
      </p>
      <div className="ps-poules" style={{ "--kol": kolommen } as React.CSSProperties}>
        {lijst.map((i) => {
          const p = st.pools[i], af = D.pouleAf(p);
          const volgorde = [...p.ranking, ...p.players.filter((x) => !p.ranking.includes(x))];
          return (
            <section key={i} className={"ps-poule" + (af ? " klaar" : "")} data-poule={p.name}>
              <header>
                <b>Poule {p.name}</b>
                <span className="ps-bord">Bord {p.board}</span>
                <span className={"ps-status" + (af ? " klaar" : "")}>{af ? "Klaar ✓" : "Bezig"}</span>
              </header>
              <ol>
                {volgorde.map((pid) => {
                  const plek = p.ranking.indexOf(pid) + 1;
                  const doel = af && plek ? doorgang(pid, plek, p.players.length) : "";
                  return (
                    <li key={pid} className={plek ? "geplaatst" : ""}>
                      <span className="plek">{plek || ""}</span>
                      <span className="nm">{naam(pid)}</span>
                      {doel && <span className={"dg dg-" + (doel === "?" ? "VR" : doel)} data-doorgang={doel}>{doel}</span>}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function SchemaBlad({ st, k, start, deel, delen }: { st: D.Stand; k: D.SchemaKey; start: number; deel: number; delen: number }) {
  const res = useMemo(() => D.koResolve(st), [st]);
  const br = st.ko!.brackets[k]!;
  if (br.size < 2) {
    return <div className="ps-midden"><p className="ps-groot">🏆 {D.spelerNaam(st, br.slots[0])}</p></div>;
  }
  const bs = D.koBracketState(st, res, k)!;
  const pos = wachtPositie(res);
  const R = D.log2(br.size);
  const derde = res.map[k + ":T"];
  return (
    <div className="ps-schema" data-schema={k}>
      <p className="ps-samenvatting">
        {bs.champion ? <>🏆 Winnaar: <b>{D.spelerNaam(st, bs.champion)}</b></> : <>Gespeeld {bs.played} van {bs.total}{bs.current ? <> · Nu: <b>{bs.current}</b></> : null}</>}
        {start > 0 && <> · <span data-vanaf>{D.roundName(br.size, start - 1)} is gespeeld; hier vanaf de {D.roundName(br.size, start).toLowerCase()}</span></>}
      </p>
      <div className="ps-bracket">
        {schemaRondes(br.size, start).map((r) => (
          <div key={r} className="ps-ronde">
            <h3>{D.roundName(br.size, r)}</h3>
            <div className="ps-rcol">
              {wedstrijdenInDeel(res, k, br.size, r, deel, delen).map((d) => <Vak key={d.id} st={st} d={d} pos={pos[d.id]} />)}
            </div>
            {r === R - 1 && derde && (
              <div className="ps-derde"><h3>3e/4e plaats</h3><Vak st={st} d={derde} pos={pos[derde.id]} /></div>
            )}
          </div>
        ))}
      </div>
      <Legenda />
    </div>
  );
}

function Vak({ st, d, pos }: { st: D.Stand; d: D.Wedstrijd; pos?: number }) {
  const naam = (p: string | null) => D.spelerNaam(st, p);
  const tag = (p: string | null) => D.herkomst(st, p);
  if (d.bye) {
    return (
      <div className="ps-m st-bye" data-wedstrijd={d.id}>
        <div className="ps-mk">vrijloting</div>
        <div className="ps-sp win"><span>{naam(d.winner)}</span><small>{tag(d.winner)}</small></div>
      </div>
    );
  }
  const m = d.meta || {};
  let kop: React.ReactNode = null;
  if (d.status === "bord") kop = <><b className="ps-nu">Bord {m.board} · NU</b><span>Teller: {D.tellerNaam(st, m.teller)}</span></>;
  else if (d.status === "gereed") kop = <b className="ps-volgende">{pos === 1 ? "Als volgende aan de beurt" : `Volgende #${pos ?? "?"}`}</b>;
  else if (d.status === "gespeeld") kop = <span>Gespeeld{m.playedOn ? " · bord " + m.playedOn : ""}</span>;
  else kop = <span>&nbsp;</span>;
  const speler = (i: number) => {
    const p = d.players[i];
    if (p == null) return <div className="ps-sp leeg"><span>nog onbekend</span></div>;
    const cls = d.winner ? (d.winner === p ? "win" : "verlies") : "";
    return <div className={"ps-sp " + cls}><span>{d.winner === p ? "✓ " : ""}{naam(p)}</span><small>{tag(p)}</small></div>;
  };
  return (
    <div className={"ps-m st-" + d.status} data-wedstrijd={d.id} data-status={d.status}>
      <div className="ps-mk">{kop}</div>
      {speler(0)}{speler(1)}
    </div>
  );
}

function Legenda() {
  return (
    <div className="ps-legenda">
      <span><i className="l-bord" /> Nu bezig</span>
      <span><i className="l-gereed" /> Aan de beurt</span>
      <span><i className="l-gespeeld" /> Gespeeld (✓ = winnaar)</span>
      <span><i className="l-wacht" /> Wacht op winnaar vorige ronde</span>
    </div>
  );
}

function NuEnStraks({ st }: { st: D.Stand }) {
  const res = useMemo(() => D.koResolve(st), [st]);
  const borden = bordenNu(st, res);
  const rij = wachtrij(res).slice(0, 10);
  const naam = (p: string | null) => D.spelerNaam(st, p);
  const kort = (d: D.Wedstrijd) => (d.br === "W" ? "WR" : "VR") + " · " + (d.third ? "3e/4e plaats" : D.roundName(d.size, d.r));
  return (
    <div className="ps-nu-wrap" data-nu-en-straks>
      <section>
        <h3>Nu op de borden</h3>
        <div className="ps-borden">
          {borden.map((b) => (
            <div key={b.n} className={"ps-bk" + (b.wedstrijd ? " bezet" : "") + (b.uit ? " uit" : "")} data-bord={b.n}>
              <div className="ps-bk-n">Bord {b.n}</div>
              {b.uit ? <div className="ps-bk-leeg">Niet in gebruik</div> : b.wedstrijd ? (
                <>
                  <div className="ps-bk-r">{kort(b.wedstrijd)}</div>
                  <div className="ps-bk-sp">{naam(b.wedstrijd.players[0])}</div>
                  <div className="ps-bk-tegen">tegen</div>
                  <div className="ps-bk-sp">{naam(b.wedstrijd.players[1])}</div>
                  <div className="ps-bk-t">Teller: {D.tellerNaam(st, b.wedstrijd.meta?.teller)}</div>
                </>
              ) : <div className="ps-bk-leeg">Vrij</div>}
            </div>
          ))}
        </div>
      </section>
      <section className="ps-straks">
        <h3>Straks aan de beurt</h3>
        {rij.length ? (
          <ol>
            {rij.map((d, i) => {
              const w = wachtOp(st, res, d);
              return (
                <li key={d.id} data-straks={d.id}>
                  <span className="nr">{i + 1}</span>
                  <span className="wie">{naam(d.players[0])} <i>–</i> {naam(d.players[1])}</span>
                  <span className="wat">{kort(d)}{w && <b className="ps-wacht-op" data-wacht-op> · wacht op {naam(w.pid)} ({w.rol} op bord {w.bord})</b>}</span>
                </li>
              );
            })}
          </ol>
        ) : <p className="ps-sub">Geen wedstrijden in de wachtrij. De volgende ronde begint zodra de lopende wedstrijden klaar zijn.</p>}
        <p className="ps-voetnoot">Wedstrijden gaan naar het eerstvolgende vrije bord.</p>
      </section>
    </div>
  );
}

/** v2 fase 8: per bord de live stand, en de QR-code naar de livepagina (als live meekijken aan staat). */
function LiveBorden({ st, data, borden }: { st: D.Stand | null; data: SchermData; borden: LiveBord[] }) {
  const naam = (id: string) => (st ? D.spelerNaam(st, id) : "?");
  const persoon = (id: string) => data.personen?.[id] ?? naam(id);
  const kol = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(borden.length * 1.4))));
  const [qr, setQr] = useState<string | null>(null);
  const url = data.livecode && typeof window !== "undefined" ? `${window.location.origin}/live/${data.livecode}` : null;
  useEffect(() => {
    if (!url) { setQr(null); return; }
    let weg = false;
    void import("qrcode").then((Q) => Q.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" })).then((s) => { if (!weg) setQr(s); }).catch(() => {});
    return () => { weg = true; };
  }, [url]);
  return (
    <div className="ps-live-wrap" data-live-borden={borden.length}>
      <div className="ps-live-raster" style={{ "--kol": kol } as React.CSSProperties}>
        {borden.map((b) => <BordKaart key={b.id} b={b} naam={naam} persoon={persoon} ronde={rondeLabel(st, b.sleutel)} />)}
      </div>
      {url && qr && (
        <aside className="ps-live-qr" data-live-qr>
          <div className="ps-live-qr-code" dangerouslySetInnerHTML={{ __html: qr }} />
          <p>Kijk live mee op je telefoon</p>
          <b>{url.replace(/^https?:\/\//, "")}</b>
        </aside>
      )}
    </div>
  );
}

function Winnaars({ st }: { st: D.Stand }) {
  const lijst = winnaarsOverzicht(st);
  return (
    <div className="ps-winnaars" data-winnaars>
      {lijst.map((w) => (
        <section key={w.key} className={"ps-win ps-win-" + w.key}>
          <h3>{w.titel}</h3>
          {w.plekken.map((p) => (
            <div key={p.plek} className={"ps-plek p" + p.plek}>
              <span className="pl">{p.plek === 1 ? "🏆" : p.plek + "e"}</span>
              <span className="nm">{D.spelerNaam(st, p.pid)}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/* ---------- sponsoren ---------- */
function Logo({ s }: { s: SchermSponsor }) {
  return (
    <span className="ps-logo-tegel">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl(s.logo)!} alt={s.naam} />
    </span>
  );
}

const PER_GROEP = 6;

/** Vaste balk onder in beeld: logo's wisselen per groep, of schuiven als doorlopende band. */
function Sponsorbalk({ sponsoren, stijl }: { sponsoren: SchermSponsor[]; stijl: "wisselen" | "schuiven" }) {
  const groepen = Math.ceil(sponsoren.length / PER_GROEP);
  const [groep, setGroep] = useState(0);
  useEffect(() => {
    if (stijl !== "wisselen" || groepen < 2) return;
    const t = setInterval(() => setGroep((g) => (g + 1) % groepen), 6000);
    return () => clearInterval(t);
  }, [stijl, groepen]);
  if (stijl === "schuiven") return <SchuivendeBalk sponsoren={sponsoren} />;
  const g = groep % Math.max(1, groepen);
  const zichtbaar = sponsoren.slice(g * PER_GROEP, (g + 1) * PER_GROEP);
  return (
    <div className="ps-balk" data-sponsorbalk="wisselen" data-groep={g}>
      <div className="ps-balk-groep" key={g}>{zichtbaar.map((s) => <Logo key={s.id} s={s} />)}</div>
    </div>
  );
}

/** Doorlopende band. Passen alle logo's naast elkaar, dan staat hij stil (gecentreerd); anders schuift hij met
 *  vaste snelheid naar links en vullen de logo's hem naadloos aan vanaf de rechterkant (twee kopieën achter
 *  elkaar, één kopie is breder dan de balk). */
function SchuivendeBalk({ sponsoren }: { sponsoren: SchermSponsor[] }) {
  const balk = useRef<HTMLDivElement>(null), kopie = useRef<HTMLDivElement>(null);
  // kopie = breedte van één kopie (periode van de beweging); inhoud = zonder de tussenruimte na het laatste logo
  const [maat, setMaat] = useState<{ balk: number; kopie: number; inhoud: number } | null>(null);
  useLayoutEffect(() => {
    const meet = () => {
      if (!balk.current || !kopie.current) return;
      const laatste = kopie.current.lastElementChild;
      const marge = laatste ? parseFloat(getComputedStyle(laatste).marginRight) || 0 : 0;
      const m = { balk: balk.current.clientWidth, kopie: kopie.current.offsetWidth, inhoud: kopie.current.offsetWidth - marge };
      setMaat((o) => (o && o.balk === m.balk && o.kopie === m.kopie && o.inhoud === m.inhoud ? o : m));
    };
    meet();
    const ro = new ResizeObserver(meet);
    if (balk.current) ro.observe(balk.current);
    if (kopie.current) ro.observe(kopie.current);
    // logo's die later laden veranderen de breedte niet (vaste tegels), maar meet voor de zekerheid nog eens
    const t = setTimeout(meet, 1500);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [sponsoren]);
  const schuift = !!maat && maat.inhoud > maat.balk;
  const duur = maat ? Math.max(8, maat.kopie / (maat.balk * 0.07)) : 0; // ±7% van de balkbreedte per seconde
  return (
    <div ref={balk} className={`ps-balk ${schuift ? "ps-balk-schuiven" : ""}`} data-sponsorbalk="schuiven" data-beweegt={schuift ? "ja" : "nee"}>
      <div className={schuift ? "ps-band" : "ps-band-stil"}
        style={schuift ? ({ animationDuration: duur.toFixed(1) + "s", "--ps-schuif": -maat!.kopie + "px" } as React.CSSProperties) : undefined}>
        <div ref={kopie} className="ps-band-kopie">{sponsoren.map((s) => <Logo key={s.id} s={s} />)}</div>
        {schuift && <div className="ps-band-kopie" aria-hidden>{sponsoren.map((s) => <Logo key={s.id} s={s} />)}</div>}
      </div>
    </div>
  );
}

/** Volledig sponsorscherm: hoofdsponsor groot, de rest eronder. */
function Sponsorscherm({ sponsoren }: { sponsoren: SchermSponsor[] }) {
  const hoofd = sponsoren.find((s) => s.hoofdsponsor);
  const rest = sponsoren.filter((s) => s !== hoofd);
  const kol = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(rest.length * 1.8))));
  return (
    <div className="ps-sponsorscherm" data-sponsorscherm>
      {hoofd && (
        <div className="ps-sp-hoofd">
          <Logo s={hoofd} />
          <p>Hoofdsponsor</p>
        </div>
      )}
      {rest.length > 0 && (
        <div className="ps-sp-raster" style={{ "--kol": kol } as React.CSSProperties}>
          {rest.map((s) => <Logo key={s.id} s={s} />)}
        </div>
      )}
    </div>
  );
}
