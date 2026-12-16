"use client";
/*
 * Livepagina voor kijkers (v2 fase 8), voor de telefoon. Eén keer alles ophalen (live_ophalen), daarna:
 *  - "bord": kleine stand van één bord → direct verwerken (geen databasevraag);
 *  - "wijziging": stand of wedstrijdstatus veranderd → opnieuw ophalen, met een willekeurige vertraging zodat
 *    honderden kijkers niet tegelijk de database vragen;
 *  - "code": live uitgezet of nieuwe code → opnieuw ophalen (dan "niet beschikbaar").
 * Terugval: elke minuut opnieuw ophalen, en bij terugkomen in beeld of na herverbinden.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as D from "@dart/logica";
import { bordBijwerken, bordenUit, ledenUitStand, liveToestand, rondeLabel, formatKort, type LiveBord, type LiveWedstrijd } from "@dart/logica/live";
import { pouleStand, pouleWedstrijden, tiebreakersVan, uitslagTekst } from "@dart/logica/poulestand";
import { ranglijst, statTekst, type Ranglijst, type StatRegel } from "@dart/logica/statistieken";
import { isLegeStand } from "@dart/logica/scherm";
import { browserClient } from "@/lib/supabase/client";
import { datumLang } from "@/lib/tijd";
import { logoUrl } from "@/lib/logo";
import { RanglijstKaart } from "@/components/statistieken";
import { BordKaart } from "./bordkaart";

export type LiveData = {
  naam: string; datum: string; locatie: string | null; status: string; type?: "enkel" | "koppels";
  organisatie: string; logo?: string | null; livecode: string; versie: number;
  stand: D.Stand | Record<string, never>;
  borden: LiveWedstrijd[];
  personen: Record<string, string>;
  statistieken: (StatRegel & { wedstrijd_id: string })[];
};

type Tab = "borden" | "poules" | "schema" | "statistieken";

export function Livepagina({ code, begin }: { code: string; begin: LiveData }) {
  const [data, setData] = useState<LiveData>(begin);
  const [weg, setWeg] = useState(false);
  const [verbonden, setVerbonden] = useState(false);
  const st = useMemo(() => (isLegeStand(data.stand) ? null : D.normaliseer(structuredClone(data.stand as D.Stand))), [data.stand]);
  const leden = useMemo(() => ledenUitStand(st), [st]);
  const [borden, setBorden] = useState<LiveBord[]>(() => bordenUit(begin.borden, ledenUitStand(isLegeStand(begin.stand) ? null : (begin.stand as D.Stand))));
  const [detail, setDetail] = useState<string | null>(null);
  const [detailVersie, setDetailVersie] = useState(0);

  /* ---------- ophalen ---------- */
  const bezig = useRef(false), nogmaals = useRef(false);
  const ophalen = useCallback(async () => {
    if (bezig.current) { nogmaals.current = true; return; }
    bezig.current = true;
    try {
      do {
        nogmaals.current = false;
        const { data: d, error } = await browserClient().rpc("live_ophalen", { p_code: code });
        if (error) break;
        if (!d) { setWeg(true); break; }
        const nieuw = d as LiveData;
        setData(nieuw);
        setBorden(bordenUit(nieuw.borden, ledenUitStand(isLegeStand(nieuw.stand) ? null : (nieuw.stand as D.Stand))));
      } while (nogmaals.current);
    } finally { bezig.current = false; }
  }, [code]);

  // "wijziging" komt bij alle kijkers tegelijk: spreid het ophalen over ruim twee seconden
  const later = useRef<ReturnType<typeof setTimeout> | null>(null);
  const straks = useCallback(() => {
    if (later.current) return;
    later.current = setTimeout(() => { later.current = null; void ophalen(); }, 300 + Math.random() * 2200);
  }, [ophalen]);

  const ledenRef = useRef(leden);
  ledenRef.current = leden;
  useEffect(() => {
    const sb = browserClient();
    const kanaal = sb.channel("live:" + code)
      .on("broadcast", { event: "bord" }, ({ payload }) => {
        const b = payload as LiveBord;
        if (!b?.id) return;
        setBorden((l) => bordBijwerken(l, b));
        setDetailVersie((v) => v + 1);
      })
      .on("broadcast", { event: "wijziging" }, ({ payload }) => {
        if ((payload as { soort?: string })?.soort === "code") void ophalen(); else straks();
      })
      .subscribe((s) => {
        setVerbonden(s === "SUBSCRIBED");
        if (s === "SUBSCRIBED") straks();
      });
    const peil = setInterval(() => { void ophalen(); }, 60000);
    const zichtbaar = () => { if (document.visibilityState === "visible") straks(); };
    document.addEventListener("visibilitychange", zichtbaar);
    window.addEventListener("online", straks);
    return () => {
      clearInterval(peil);
      if (later.current) clearTimeout(later.current);
      document.removeEventListener("visibilitychange", zichtbaar);
      window.removeEventListener("online", straks);
      void sb.removeChannel(kanaal);
    };
  }, [code, ophalen, straks]);

  /* ---------- namen ---------- */
  const naam = useCallback((id: string) => (st ? D.spelerNaam(st, id) : "?"), [st]);
  const persoon = useCallback((id: string) => data.personen?.[id] ?? naam(id), [data.personen, naam]);

  /* ---------- tabs ---------- */
  const fase = st?.phase ?? "register";
  const tabs: { id: Tab; label: string }[] = [
    { id: "borden", label: "Borden" },
    ...(st && st.pools.length && (fase === "poolplay" || fase === "knockout") ? [{ id: "poules" as Tab, label: "Poules" }] : []),
    ...(st?.ko ? [{ id: "schema" as Tab, label: "Schema" }] : []),
    ...(data.statistieken.length ? [{ id: "statistieken" as Tab, label: "Statistieken" }] : []),
  ];
  const [tab, setTab] = useState<Tab>("borden");
  const actief = tabs.some((t) => t.id === tab) ? tab : "borden";

  if (weg) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8 text-center" data-live-weg>
        <div>
          <h1 className="text-2xl font-bold">Live meekijken is niet (meer) beschikbaar</h1>
          <p className="mt-3 text-gedempt">De organisator heeft live meekijken uitgezet of een nieuwe link gemaakt.</p>
        </div>
      </main>
    );
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-3xl pb-10" data-livepagina data-versie={data.versie} data-verbonden={verbonden ? "1" : "0"}>
      <header className="sticky top-0 z-10 border-b border-rand bg-achtergrond/95 px-4 pt-3 backdrop-blur">
        <div className="flex items-center gap-3">
          {data.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl(data.logo)!} alt={data.organisatie} className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain p-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg leading-tight font-bold" data-toernooinaam>{data.naam}</h1>
            <p className="truncate text-xs text-gedempt first-letter:uppercase">{datumLang(data.datum)}{data.locatie ? " · " + data.locatie : ""}</p>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-bold tracking-wide" title={verbonden ? "Live verbonden" : "Geen live verbinding"} data-live-indicator={verbonden ? "aan" : "uit"}>
            <i className={"live-puls" + (verbonden ? " aan" : "")} /> LIVE
          </span>
        </div>
        <nav className="-mb-px mt-2 flex gap-1 overflow-x-auto" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={actief === t.id} onClick={() => setTab(t.id)} data-tab={t.id}
              className={"shrink-0 border-b-2 px-3 py-2 text-sm font-semibold " + (actief === t.id ? "border-accent text-tekst" : "border-transparent text-gedempt")}>
              {t.label}{t.id === "borden" && borden.length ? ` (${borden.length})` : ""}
            </button>
          ))}
        </nav>
      </header>

      <main className="px-4 pt-4">
        {actief === "borden" && <Borden st={st} borden={borden} status={data.status} naam={naam} persoon={persoon} kies={setDetail} />}
        {actief === "poules" && st && <Poules st={st} naam={naam} />}
        {actief === "schema" && st && <Schema st={st} naam={naam} />}
        {actief === "statistieken" && <Statistieken regels={data.statistieken} koppels={data.type === "koppels"} naam={naam} persoon={persoon} />}
      </main>

      {detail && (
        <Detail code={code} id={detail} versie={detailVersie} st={st} leden={leden} naam={naam} persoon={persoon} sluit={() => setDetail(null)} />
      )}
    </div>
  );
}

/* ---------- borden ---------- */
function Borden({ st, borden, status, naam, persoon, kies }: {
  st: D.Stand | null; borden: LiveBord[]; status: string; naam: (id: string) => string; persoon: (id: string) => string; kies: (id: string) => void;
}) {
  if (!st || st.phase === "register") return <Leeg tekst="Het toernooi is nog niet begonnen. Zodra er gegooid wordt, zie je hier per bord de stand." />;
  if (status === "afgerond" || (st.phase === "knockout" && D.koKlaar(st))) {
    const w = D.koResolve(st);
    const winnaar = st.ko ? D.koBracketState(st, w, "W")?.champion : null;
    return <Leeg tekst={winnaar ? `Het toernooi is afgelopen. Winnaar: ${naam(winnaar)} 🏆` : "Het toernooi is afgelopen."} />;
  }
  if (!borden.length) return <Leeg tekst="Er wordt nu op geen enkel bord met een tablet gespeeld. Kijk bij Poules of Schema voor de stand." />;
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-live-borden>
      {borden.map((b) => (
        <BordKaart key={b.id} b={b} naam={naam} persoon={persoon} ronde={rondeLabel(st, b.sleutel)} onKies={() => kies(b.id)} />
      ))}
      <p className="text-center text-xs text-gedempt sm:col-span-2">Tik op een bord voor alle beurten.</p>
    </div>
  );
}

function Leeg({ tekst }: { tekst: string }) {
  return <p className="kaart text-center text-gedempt" data-leeg>{tekst}</p>;
}

/* ---------- poules ---------- */
function Poules({ st, naam }: { st: D.Stand; naam: (id: string) => string }) {
  const tb = tiebreakersVan(st);
  return (
    <div className="space-y-3" data-live-poules>
      {st.pools.map((p) => {
        const ws = pouleWedstrijden(p);
        const metUitslag = ws.some((w) => w.uitslag);
        const af = p.players.length > 0 && p.ranking.length === p.players.length;
        const rijen = metUitslag ? pouleStand(p, tb).rijen : null;
        const volgorde = [...p.ranking, ...p.players.filter((x) => !p.ranking.includes(x))];
        return (
          <section key={p.name} className="kaart" data-poule={p.name}>
            <header className="mb-2 flex items-baseline gap-2">
              <h2 className="font-bold">Poule {p.name}</h2>
              <span className="text-sm text-gedempt">Bord {p.board}</span>
              <span className={"pil ml-auto " + (af ? "text-accent" : "text-gedempt")}>{af ? "Klaar" : "Bezig"}</span>
            </header>
            {rijen ? (
              <table className="w-full text-sm tabular-nums">
                <thead className="text-xs text-gedempt"><tr><th className="w-6 text-left">#</th><th className="text-left">Naam</th><th className="text-right" title="Gewonnen">W</th><th className="text-right" title="Verloren">V</th><th className="text-right" title="Legsaldo">+/-</th></tr></thead>
                <tbody>
                  {rijen.map((r) => (
                    <tr key={r.id} className="border-t border-rand"><td className="py-1">{r.plek}</td><td className="truncate font-semibold">{naam(r.id)}</td><td className="text-right">{r.gewonnen}</td><td className="text-right">{r.verloren}</td><td className="text-right">{r.saldo > 0 ? "+" : ""}{r.saldo}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <ol className="space-y-0.5 text-sm">
                {volgorde.map((id) => {
                  const plek = p.ranking.indexOf(id) + 1;
                  return <li key={id} className="flex gap-2"><span className="w-5 text-gedempt">{plek || ""}</span><span className="font-semibold">{naam(id)}</span></li>;
                })}
              </ol>
            )}
            {metUitslag && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-gedempt">Wedstrijden</summary>
                <ul className="mt-1 space-y-0.5">
                  {ws.map((w) => (
                    <li key={w.sleutel} className="flex justify-between gap-2">
                      <span className="truncate">{naam(w.a)} – {naam(w.b)}</span>
                      <span className="shrink-0 tabular-nums text-gedempt">{w.uitslag ? uitslagTekst(w.uitslag, w.a) : ""}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* ---------- schema ---------- */
function Schema({ st, naam }: { st: D.Stand; naam: (id: string) => string }) {
  const res = useMemo(() => D.koResolve(st), [st]);
  const ko = st.ko!;
  const keys = (["W", "L"] as D.SchemaKey[]).filter((k) => (ko.brackets[k]?.size ?? 0) >= 2);
  return (
    <div className="space-y-5" data-live-schema>
      {keys.map((k) => {
        const br = ko.brackets[k]!;
        const R = D.log2(br.size);
        const kampioen = D.koBracketState(st, res, k)?.champion;
        return (
          <section key={k}>
            <h2 className="mb-2 text-lg font-bold">{D.schemaTitel(k)}{kampioen ? <span className="ml-2 text-base font-normal">🏆 {naam(kampioen)}</span> : null}</h2>
            {Array.from({ length: R }, (_, r) => {
              const ws = res.list.filter((d) => d.br === k && d.r === r && !d.third && !d.bye);
              const derde = r === R - 1 ? res.map[k + ":T"] : undefined;
              if (!ws.length && !derde) return null;
              return (
                <div key={r} className="mb-3">
                  <h3 className="mb-1 text-sm font-semibold text-gedempt">{D.roundName(br.size, r)}</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[...ws, ...(derde ? [derde] : [])].map((d) => <SchemaVak key={d.id} d={d} naam={naam} derde={d === derde} />)}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function SchemaVak({ d, naam, derde }: { d: D.Wedstrijd; naam: (id: string) => string; derde: boolean }) {
  const kop = d.status === "bord" ? <b className="text-accent">Bord {d.meta?.board} · nu</b>
    : d.status === "gespeeld" ? <span>Gespeeld</span>
    : d.status === "gereed" ? <span>Wacht op een bord</span> : <span>&nbsp;</span>;
  const sp = (i: number) => {
    const p = d.players[i];
    if (p == null) return <div className="text-gedempt italic">nog onbekend</div>;
    return <div className={d.winner ? (d.winner === p ? "font-bold" : "text-gedempt") : "font-semibold"}>{d.winner === p ? "✓ " : ""}{naam(p)}</div>;
  };
  return (
    <div className={"rounded-xl border px-3 py-2 text-sm " + (d.status === "bord" ? "border-accent" : "border-rand")} data-schemavak={d.id} data-status={d.status}>
      <div className="mb-0.5 flex justify-between text-xs text-gedempt">{kop}{derde && <span>3e/4e plaats</span>}</div>
      {sp(0)}{sp(1)}
    </div>
  );
}

/* ---------- statistieken ---------- */
const LIJSTEN: Ranglijst[] = ["gemiddelde", "first9", "n180", "hoogsteFinish", "kortsteLeg"];

function Statistieken({ regels, koppels, naam, persoon }: {
  regels: (StatRegel & { wedstrijd_id: string })[]; koppels: boolean; naam: (id: string) => string; persoon: (id: string) => string;
}) {
  return (
    <div className="space-y-4" data-live-statistieken>
      <p className="text-sm text-gedempt">Over alle bevestigde wedstrijden die op een tablet gespeeld zijn.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {LIJSTEN.filter((op) => !(koppels && op === "kortsteLeg")).map((op) => (
          <RanglijstKaart key={op} op={op} lijst={ranglijst(regels, op)} naam={persoon} />
        ))}
      </div>
      {koppels && (
        <>
          <h2 className="text-lg font-bold">Teams</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <RanglijstKaart op="gemiddelde" lijst={ranglijst(regels, "gemiddelde", "teams")} naam={naam} />
            <RanglijstKaart op="kortsteLeg" lijst={ranglijst(regels, "kortsteLeg", "teams")} naam={naam} />
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- detail van één wedstrijd ---------- */
function Detail({ code, id, versie, st, leden, naam, persoon, sluit }: {
  code: string; id: string; versie: number; st: D.Stand | null; leden: Record<string, string[]>;
  naam: (id: string) => string; persoon: (id: string) => string; sluit: () => void;
}) {
  const [w, setW] = useState<LiveWedstrijd | null>(null);
  const [fout, setFout] = useState(false);
  // bij een nieuw bordbericht opnieuw ophalen, hooguit eens per twee seconden (alleen wie het detail open heeft)
  const laatst = useRef(0);
  const wacht = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const haal = async () => {
      laatst.current = Date.now();
      const { data, error } = await browserClient().rpc("live_wedstrijd", { p_code: code, p_wedstrijd: id });
      if (error || !data) { setFout(true); return; }
      setFout(false);
      setW(data as LiveWedstrijd);
    };
    const over = 2000 - (Date.now() - laatst.current);
    if (over <= 0) void haal();
    else if (!wacht.current) wacht.current = setTimeout(() => { wacht.current = null; void haal(); }, over);
  }, [code, id, versie]);
  useEffect(() => () => { if (wacht.current) clearTimeout(wacht.current); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") sluit(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [sluit]);

  const t = useMemo(() => { try { return w ? liveToestand(w, leden) : null; } catch { return null; } }, [w, leden]);
  const metPersoon = !!w && ((leden[w.a]?.length ?? 0) > 1 || (leden[w.b]?.length ?? 0) > 1);

  // de leg die nu loopt (na een gewonnen leg: de nieuwe, nog lege leg); eerdere legs eronder, ingeklapt
  const huidig = t ? t.legs[t.legs.length - 1] : undefined;
  const metBeurten = t ? [...t.legs].reverse().find((l) => l.beurten.length) : undefined;
  const eerder = t ? [...t.legs].reverse().filter((l) => l.beurten.length && l !== huidig) : [];
  const rest = (id: string) => {
    if (!w || !t) return null;
    if (t.aan) return t.aan.rest[id];
    const eigen = (huidig?.beurten ?? []).filter((x) => x.deelnemer === id);
    return eigen.length ? eigen[eigen.length - 1].restNa : w.format.start;
  };
  const laatste = metBeurten?.beurten[metBeurten.beurten.length - 1];

  // scorebord over het hele scherm: groot, zoals een scorebord in de zaal
  return (
    <div className="fixed inset-0 z-20 overflow-y-auto bg-[#05080b]" data-live-detail={id}>
      <div className="mx-auto flex min-h-full max-w-5xl flex-col p-3 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <p className="min-w-0 flex-1 text-sm text-gedempt sm:text-base">
            {w ? <><b className="text-tekst">Bord {w.bord ?? "?"}</b> · {rondeLabel(st, w.sleutel)} · {formatKort(w.format)}</> : "Laden…"}
          </p>
          <button className="knop min-h-11 px-4 text-lg" onClick={sluit} aria-label="Sluiten">✕</button>
        </div>
        {fout && <p className="text-gedempt">Deze wedstrijd is niet meer te zien.</p>}
        {w && t && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:gap-4" data-scorebord>
              {[w.a, w.b].map((id) => {
                const aan = !t.klaar && t.aan?.deelnemer === id;
                const st8 = t.stats[id];
                return (
                  <section key={id} className={`flex min-w-0 flex-col rounded-2xl border-4 p-3 sm:p-5 ${aan ? "border-accent bg-[#0f2a1c]" : t.winnaar === id ? "border-let-op bg-vlak" : "border-transparent bg-vlak"}`}
                    data-sb-speler={id} data-actief={aan ? "ja" : "nee"}>
                    <p className="line-clamp-2 min-h-[2.5em] break-words text-lg font-bold leading-tight sm:text-2xl">{aan && <span className="text-accent">▶ </span>}{naam(id)}</p>
                    <p className="min-h-7 truncate text-lg font-bold text-accent sm:text-2xl">{aan && t.aan?.persoon && metPersoon ? persoon(t.aan.persoon) : ""}</p>
                    <p className="text-center text-[clamp(3.5rem,19vw,11rem)] font-black leading-none tabular-nums" data-sb-rest>{t.winnaar === id ? "🏆" : rest(id)}</p>
                    <p className="min-h-7 text-center text-base font-bold text-let-op sm:text-xl" data-sb-advies>{aan ? t.aan?.advies ?? "" : ""}</p>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <div className="text-center">
                        <p className="text-xs uppercase tracking-wide text-gedempt">{w.format.sets > 1 ? "Sets · legs" : "Legs"}</p>
                        <p className="text-4xl font-black tabular-nums sm:text-5xl" data-sb-legs>
                          {w.format.sets > 1 ? <>{t.setsGewonnen[id]}<span className="text-gedempt"> · </span></> : null}{t.legsGewonnen[id]}
                        </p>
                      </div>
                      <div className="text-right text-sm text-gedempt sm:text-base">
                        <p>gem. <b className="text-xl text-tekst sm:text-2xl">{statTekst(st8?.darts ? st8.gemiddelde : null, "gem")}</b></p>
                        <p>{st8?.darts ?? 0} darts</p>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
            <p className="my-3 text-center text-lg sm:text-2xl" data-sb-laatste>
              {t.klaar && t.winnaar ? <b className="text-let-op">{naam(t.winnaar)} wint de wedstrijd</b>
                : laatste ? <>Laatste: {naam(laatste.deelnemer)} <b className={laatste.bust ? "text-gevaar" : laatste.uit ? "text-accent" : laatste.score >= 100 ? "text-let-op" : ""}>{laatste.bust ? "bust" : laatste.uit ? `uit met ${laatste.score}` : laatste.score}</b></>
                : <span className="text-gedempt">Er is nog niet gegooid.</span>}
            </p>
            {huidig && huidig.beurten.length > 0 && (
              <section className="kaart mb-3" data-detail-leg={`${huidig.set}:${huidig.leg}`}>
                <h3 className="mb-1 text-sm font-semibold">
                  {w.format.sets > 1 ? `Set ${huidig.set} · ` : ""}Leg {huidig.leg}
                  {huidig.winnaar && <span className="ml-2 font-normal text-gedempt">gewonnen door {naam(huidig.winnaar)} ({huidig.darts[huidig.winnaar]} darts)</span>}
                </h3>
                <LegTabel w={w} l={huidig} persoon={metPersoon ? persoon : null} />
              </section>
            )}
            <section className="kaart mb-3">
              <table className="w-full text-sm tabular-nums sm:text-base" data-detail-stats>
                <thead className="text-xs text-gedempt"><tr><th /><th className="text-right">{naam(w.a)}</th><th className="text-right">{naam(w.b)}</th></tr></thead>
                <tbody>
                  <Rij label="Gemiddelde" a={statTekst(t.stats[w.a]?.darts ? t.stats[w.a].gemiddelde : null, "gem")} b={statTekst(t.stats[w.b]?.darts ? t.stats[w.b].gemiddelde : null, "gem")} />
                  <Rij label="180" a={t.stats[w.a]?.n180 ?? 0} b={t.stats[w.b]?.n180 ?? 0} />
                  <Rij label="140+" a={t.stats[w.a]?.n140 ?? 0} b={t.stats[w.b]?.n140 ?? 0} />
                  <Rij label="100+" a={t.stats[w.a]?.n100 ?? 0} b={t.stats[w.b]?.n100 ?? 0} />
                  <Rij label="Hoogste uit" a={statTekst(t.stats[w.a]?.hoogsteFinish ?? null)} b={statTekst(t.stats[w.b]?.hoogsteFinish ?? null)} />
                </tbody>
              </table>
            </section>
            {eerder.map((l) => (
              <details key={l.set + ":" + l.leg} className="kaart mb-2" data-detail-leg={`${l.set}:${l.leg}`}>
                <summary className="cursor-pointer">
                  <h3 className="inline text-sm font-semibold">
                    {w.format.sets > 1 ? `Set ${l.set} · ` : ""}Leg {l.leg}
                    {l.winnaar && <span className="ml-2 font-normal text-gedempt">gewonnen door {naam(l.winnaar)} ({l.darts[l.winnaar]} darts)</span>}
                  </h3>
                </summary>
                <div className="mt-2"><LegTabel w={w} l={l} persoon={metPersoon ? persoon : null} /></div>
              </details>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function Rij({ label, a, b }: { label: string; a: React.ReactNode; b: React.ReactNode }) {
  return <tr className="border-t border-rand"><td className="py-1 text-gedempt">{label}</td><td className="text-right font-semibold">{a}</td><td className="text-right font-semibold">{b}</td></tr>;
}

/** Beurten van één leg naast elkaar: per ronde de score en wat er over is. */
function LegTabel({ w, l, persoon }: { w: LiveWedstrijd; l: { beurten: { deelnemer: string; persoon: string; score: number; restNa: number; bust: boolean; uit: boolean }[] }; persoon: ((id: string) => string) | null }) {
  const kol = (id: string) => l.beurten.filter((x) => x.deelnemer === id);
  const A = kol(w.a), B = kol(w.b);
  const n = Math.max(A.length, B.length);
  const cel = (x: (typeof A)[number] | undefined) => x ? (
    <>
      <td className={"text-right " + (x.bust ? "text-gevaar" : x.uit ? "font-bold text-accent" : x.score >= 100 ? "font-bold" : "")}>
        {x.bust ? "bust" : x.score}{persoon && <span className="ml-1 text-xs font-normal text-gedempt">{persoon(x.persoon).split(" ")[0]}</span>}
      </td>
      <td className="pr-2 text-right text-gedempt">{x.restNa}</td>
    </>
  ) : <><td /><td /></>;
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-xs text-gedempt"><tr><th className="w-6 text-left">#</th><th className="text-right">Score</th><th className="pr-2 text-right">Rest</th><th className="text-right">Score</th><th className="pr-2 text-right">Rest</th></tr></thead>
      <tbody>
        {Array.from({ length: n }, (_, i) => (
          <tr key={i} className="border-t border-rand"><td className="text-gedempt">{i + 1}</td>{cel(A[i])}{cel(B[i])}</tr>
        ))}
      </tbody>
    </table>
  );
}
