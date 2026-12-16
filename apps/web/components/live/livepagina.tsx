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
const LIJSTEN: Ranglijst[] = ["gemiddelde", "first9", "n180", "hoogsteFinish", "checkoutPct", "kortsteLeg"];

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

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/60 sm:items-center" onClick={sluit} data-live-detail={id}>
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-rand bg-vlak p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-gedempt">{w ? `Bord ${w.bord ?? "?"} · ${rondeLabel(st, w.sleutel)} · ${formatKort(w.format)}` : "Laden…"}</p>
            {w && <h2 className="text-lg font-bold">{naam(w.a)} – {naam(w.b)}</h2>}
          </div>
          <button className="knop-klein" onClick={sluit} aria-label="Sluiten">✕</button>
        </div>
        {fout && <p className="text-gedempt">Deze wedstrijd is niet meer te zien.</p>}
        {w && t && (
          <>
            <table className="mb-4 w-full text-sm tabular-nums" data-detail-stats>
              <thead className="text-xs text-gedempt"><tr><th /><th className="text-right">{naam(w.a)}</th><th className="text-right">{naam(w.b)}</th></tr></thead>
              <tbody>
                {w.format.sets > 1 && <Rij label="Sets" a={t.setsGewonnen[w.a]} b={t.setsGewonnen[w.b]} />}
                <Rij label="Legs" a={t.legsGewonnen[w.a]} b={t.legsGewonnen[w.b]} />
                <Rij label="Gemiddelde" a={statTekst(t.stats[w.a]?.darts ? t.stats[w.a].gemiddelde : null, "gem")} b={statTekst(t.stats[w.b]?.darts ? t.stats[w.b].gemiddelde : null, "gem")} />
                <Rij label="180" a={t.stats[w.a]?.n180 ?? 0} b={t.stats[w.b]?.n180 ?? 0} />
                <Rij label="140+" a={t.stats[w.a]?.n140 ?? 0} b={t.stats[w.b]?.n140 ?? 0} />
                <Rij label="100+" a={t.stats[w.a]?.n100 ?? 0} b={t.stats[w.b]?.n100 ?? 0} />
                <Rij label="Hoogste uit" a={statTekst(t.stats[w.a]?.hoogsteFinish ?? null)} b={statTekst(t.stats[w.b]?.hoogsteFinish ?? null)} />
                <Rij label="Checkout" a={coTekst(t.stats[w.a])} b={coTekst(t.stats[w.b])} />
              </tbody>
            </table>
            {[...t.legs].reverse().filter((l) => l.beurten.length).map((l) => (
              <section key={l.set + ":" + l.leg} className="mb-3" data-detail-leg={`${l.set}:${l.leg}`}>
                <h3 className="mb-1 text-sm font-semibold">
                  {w.format.sets > 1 ? `Set ${l.set} · ` : ""}Leg {l.leg}
                  {l.winnaar && <span className="ml-2 font-normal text-gedempt">gewonnen door {naam(l.winnaar)} ({l.darts[l.winnaar]} darts)</span>}
                </h3>
                <LegTabel w={w} l={l} persoon={metPersoon ? persoon : null} />
              </section>
            ))}
            {!t.legs.some((l) => l.beurten.length) && <p className="text-gedempt">Er is nog niet gegooid.</p>}
          </>
        )}
      </div>
    </div>
  );
}

function coTekst(s: { checkouts: number; dartsOpDubbel: number } | undefined) {
  if (!s || !s.dartsOpDubbel) return "–";
  return `${statTekst((100 * s.checkouts) / s.dartsOpDubbel, "pct")} (${s.checkouts}/${s.dartsOpDubbel})`;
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
          <tr key={i} className="border-t border-rand"><td className="text-gedempt">{(i + 1) * 3}</td>{cel(A[i])}{cel(B[i])}</tr>
        ))}
      </tbody>
    </table>
  );
}
