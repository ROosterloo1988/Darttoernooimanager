"use client";
/*
 * Wedstrijdtafel: het toernooiverloop zoals in de offline app (Overzicht, Deelnemers, Poules,
 * Eindstanden, Knock-out, Briefjes, Afdrukken, Beheer), maar met een gedeelde stand in de database.
 */
import "./tafel.css";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as D from "@dart/logica";
import type { Stand } from "@dart/logica";
import { useStand, type Stap } from "@/lib/wedstrijdtafel/gebruik-stand";
import { browserClient } from "@/lib/supabase/client";
import { naamVan } from "@/lib/inschrijving";
import { deelnemerWoord } from "@dart/logica/deelnemers";
import { TafelContext, type Knop, type Tafel, type ToernooiInfo, type Ui, type Weergave } from "./context";
import { Overzicht, Deelnemers, Poules, Eindstanden } from "./weergaven";
import { KnockOut, Briefjes, Modals } from "./knockout";
import { Afdrukken } from "./afdrukken";
import { Beheer } from "./beheer";
import { ImportKnop } from "./importeren";

const TABS: [Weergave, string][] = [["dash", "Overzicht"], ["reg", "Deelnemers"], ["pools", "Poules"], ["rank", "Eindstanden"], ["ko", "Knock-out"], ["slips", "Briefjes"], ["print", "Afdrukken"], ["menu", "Beheer"]];

function tabMag(v: Weergave, st: Stand | null): boolean {
  const p = st ? D.FASE_NR[st.phase] : 0;
  if (v === "pools") return p >= 1;
  if (v === "rank" || v === "ko" || v === "slips") return p >= 2;
  return true;
}

type Aanwezige = { persoon_id: string; naam: string; aanwezig: boolean };
type Vraag = { titel: string; inhoud: ReactNode; knoppen: Knop<unknown>[]; klaar: (v: unknown) => void };

export function Wedstrijdtafel({ info, begin, beginStappen }: { info: ToernooiInfo; begin: { versie: number; stand: Stand | null }; beginStappen: Stap[] }) {
  const router = useRouter();
  const [toast, setToast] = useState<{ tekst: string; metOngedaan: boolean; n: number } | null>(null);
  const melding = useCallback((tekst: string, metOngedaan = false) => {
    setToast((t) => ({ tekst, metOngedaan, n: (t?.n ?? 0) + 1 }));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.metOngedaan ? 5500 : 3200);
    return () => clearTimeout(t);
  }, [toast]);
  const s = useStand(info.id, begin, beginStappen, melding);
  const { stand: st, doe, heropenen, stappen } = s;

  const uiSleutel = `wedstrijdtafel.${info.id}.ui`;
  const [ui, setUi] = useState<Ui>({ view: "dash", koTab: "W", showAll: false, sel: null, modal: null, preview: null });
  useEffect(() => {
    try {
      const o = JSON.parse(localStorage.getItem(uiSleutel) || "{}");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- eenmalig de laatst gekozen tab herstellen
      if (o && typeof o === "object") setUi((u) => ({ ...u, view: o.view ?? u.view, koTab: o.koTab ?? u.koTab, showAll: !!o.showAll }));
    } catch { /* niets */ }
  }, [uiSleutel]);
  const zetUi = useCallback((p: Partial<Ui>) => setUi((u) => {
    const n = { ...u, ...p };
    try { localStorage.setItem(uiSleutel, JSON.stringify({ view: n.view, koTab: n.koTab, showAll: n.showAll })); } catch { /* niets */ }
    return n;
  }), [uiSleutel]);
  const view: Weergave = tabMag(ui.view, st) ? ui.view : "dash";
  const ga = useCallback((v: Weergave) => { zetUi({ view: v, sel: null, preview: null }); window.scrollTo(0, 0); }, [zetUi]);

  const [vraagState, setVraag] = useState<Vraag | null>(null);
  const vraag = useCallback(<T,>(titel: string, inhoud: ReactNode, knoppen: Knop<T>[]) =>
    new Promise<T | null>((klaar) => setVraag({ titel, inhoud, knoppen: knoppen as Knop<unknown>[], klaar: klaar as (v: unknown) => void })), []);
  const sluitVraag = (v: unknown) => { vraagState?.klaar(v); setVraag(null); };

  const afronden = useCallback(async () => {
    if (!st) return;
    const res = D.eindresultaten(st);
    const { data, error } = await browserClient().rpc("toernooi_afronden", { p_toernooi: info.id, p_resultaten: res });
    if (error) { melding("Afronden mislukt: " + error.message); return; }
    melding(`Toernooi afgerond: ${data} resultaten staan in de historie`);
    router.refresh();
  }, [st, info.id, melding, router]);

  // toetsen: Escape sluit venster
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { if (vraagState) sluitVraag(null); else if (ui.modal) zetUi({ modal: null }); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const laatste = s.wachtend.length ? { label: s.wachtend[s.wachtend.length - 1] } : s.stappen.find((x) => !x.ongedaan);
  const kanOpnieuw = s.stappen.some((x) => x.ongedaan);
  const openPoules = st ? st.pools.filter((p) => !D.pouleAf(p)).length : 0;
  const briefjes = st?.ko && st.phase === "knockout" ? st.ko.boards.filter((b) => b.matchId && !(st.ko!.m[b.matchId] || {}).slip).length : 0;

  const importKnop = <ImportKnop info={info} heeftStand={!!st} offline={s.offline} vervangen={s.vervangen} heropenen={heropenen} vraag={vraag} melding={melding} klaar={() => ga("dash")} />;
  const tafel: Tafel | null = st ? { st, info, ui: { ...ui, view }, zetUi, ga, doe, melding, vraag, heropenen, stappen, afronden, wachtend: s.wachtend, offline: s.offline, importKnop } : null;

  return (
    <div className="tafel" data-versie={s.versie}>
      <div className="tafelbalk">
        <span className={`live ${s.offline ? "offline" : s.live ? "aan" : "uit"}`} data-live={s.offline ? "offline" : s.live ? "ja" : "nee"} data-wachtend={s.wachtend.length}
          title={s.offline ? "Geen verbinding: wijzigingen worden op dit apparaat bewaard en opgeslagen zodra er weer verbinding is" : s.live ? "Wijzigingen van andere apparaten komen direct binnen" : "Geen live verbinding; de stand wordt elke 30 seconden bijgewerkt"}>
          ● {s.offline ? "Offline" : s.live ? "Live" : "Niet live"}
          {s.wachtend.length > 0 ? (s.offline ? ` · ${s.wachtend.length} ${s.wachtend.length === 1 ? "wijziging wacht" : "wijzigingen wachten"}` : " · synchroniseren…") : s.bezig ? " · opslaan…" : ""}
        </span>
        <div className="spacer" />
        <span className="undolbl">{laatste ? "Laatste: " + laatste.label : ""}</span>
        <button onClick={() => s.ongedaan()} disabled={!laatste} title="Ongedaan maken">↶ Ongedaan</button>
        <button onClick={() => s.opnieuw()} disabled={!kanOpnieuw} title="Opnieuw">↷</button>
      </div>
      <nav className="subnav" aria-label="Wedstrijdtafel">
        {TABS.map(([k, l]) => (
          <button key={k} className={`tab ${view === k ? "active" : ""}`} onClick={() => ga(k)} disabled={!tabMag(k, st)} aria-current={view === k ? "page" : undefined}>
            {l}
            {k === "rank" && st?.phase === "poolplay" && openPoules > 0 && <span className="cnt">{openPoules}</span>}
            {k === "slips" && briefjes > 0 && <span className="cnt">{briefjes}</span>}
            {k === "reg" && st && <span className="cnt">{st.players.length}</span>}
          </button>
        ))}
      </nav>

      {tafel ? (
        <TafelContext.Provider value={tafel}>
          {view === "dash" && <Overzicht />}
          {view === "reg" && <Deelnemers />}
          {view === "pools" && <Poules />}
          {view === "rank" && <Eindstanden />}
          {view === "ko" && <KnockOut />}
          {view === "slips" && <Briefjes />}
          {view === "print" && <Afdrukken />}
          {view === "menu" && <Beheer />}
          <Modals />
        </TafelContext.Provider>
      ) : (
        <NogNietGestart info={info} view={view} starten={() => s.starten()} vraag={vraag} importKnop={importKnop} />
      )}

      {vraagState && (
        <div className="back" onClick={(e) => { if (e.target === e.currentTarget) sluitVraag(null); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-label={vraagState.titel}>
            <h3>{vraagState.titel}</h3>
            {vraagState.inhoud && <div>{vraagState.inhoud}</div>}
            <div className="dlg-btns">
              {vraagState.knoppen.map((b, i) => <button key={i} className={b.cls || ""} autoFocus={b.cls === "pri"} onClick={() => sluitVraag(b.value)}>{b.label}</button>)}
            </div>
          </div>
        </div>
      )}
      <div className={`toast ${toast ? "show" : ""}`} role="status" aria-live="polite">
        <span>{toast?.tekst}</span>
        {toast?.metOngedaan && <button onClick={() => { setToast(null); s.ongedaan(); }}>↶ Ongedaan maken</button>}
      </div>
    </div>
  );
}

/* ---------- vóór het sluiten van de inschrijving ---------- */
function NogNietGestart({ info, view, starten, vraag, importKnop }: { info: ToernooiInfo; view: Weergave; starten: () => void; vraag: Tafel["vraag"]; importKnop: ReactNode }) {
  const [lijst, setLijst] = useState<Aanwezige[] | null>(null);
  const sb = browserClient();
  const laden = useCallback(async () => {
    const { data } = await sb.from("inschrijvingen").select("id, persoon_id, aanwezig_op, personen(naam), team_naam, inschrijving_leden(positie, actief_tot, personen(naam))").eq("toernooi_id", info.id).eq("status", "aangemeld");
    const rijen = (data ?? []) as unknown as ({ id: string; persoon_id: string; aanwezig_op: string | null } & Parameters<typeof naamVan>[0])[];
    setLijst(rijen.map((r) => ({ persoon_id: r.id, naam: naamVan(r) || "?", aanwezig: !!r.aanwezig_op })).sort((a, b) => a.naam.localeCompare(b.naam, "nl")));
  }, [sb, info.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- eerste keer laden
    laden();
    const k = sb.channel(`tafel-inschrijvingen-${info.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "inschrijvingen", filter: `toernooi_id=eq.${info.id}` }, () => laden())
      .on("postgres_changes", { event: "*", schema: "public", table: "inschrijving_leden", filter: `toernooi_id=eq.${info.id}` }, () => laden())
      .subscribe();
    const t = setInterval(laden, 30000);
    return () => { clearInterval(t); sb.removeChannel(k); };
  }, [sb, info.id, laden]);

  const aanwezig = (lijst ?? []).filter((x) => x.aanwezig), weg = (lijst ?? []).filter((x) => !x.aanwezig);
  const koppels = info.type === "koppels", wie = deelnemerWoord(info.type ?? "enkel"), wie1 = deelnemerWoord(info.type ?? "enkel", false);
  const sluiten = async () => {
    const ok = await vraag("Inschrijving sluiten?", (
      <>
        <p>Er zijn <b>{aanwezig.length}</b> {wie} aanwezig. Alleen zij komen in de poules.</p>
        {weg.length > 0 && <p className="warn">⚠ {weg.length} aangemelde {weg.length > 1 ? wie + " zijn" : wie1 + " is"} nog niet {koppels ? "compleet ingecheckt" : "ingecheckt"} en doe{weg.length > 1 ? "n" : "t"} dan niet mee.</p>}
      </>
    ), [{ label: "Annuleren", value: false }, { label: "Sluiten en poules maken", value: true, cls: "pri" }]);
    if (ok) starten();
  };
  const stappen = (
    <div className="steps">
      <div className="step cur"><b>1. Inschrijven</b>{aanwezig.length} aanwezig</div>
      <div className="step"><b>2. Poules</b>nog indelen</div>
      <div className="step"><b>3. Eindstanden</b>—</div>
      <div className="step"><b>4. Knock-out</b>—</div>
    </div>
  );
  if (view === "print") return <Afdrukken leeg naam={info.naam} />;
  if (view === "menu") return (
    <div className="card"><h2>Instellingen</h2>
      <p>Aantal borden, doorgang naar winnaars- en verliezersronde en best of staan bij de toernooigegevens. Ze worden overgenomen zodra je de inschrijving sluit; daarna kun je ze hier aanpassen.</p>
      {info.isEigenaar && <Link className="knop" href={`/toernooien/${info.id}/bewerken`}>Toernooigegevens bewerken</Link>}
      {info.isEigenaar && (
        <>
          <h2 style={{ marginTop: "1rem" }}>Back-up importeren</h2>
          <p>Heb je het toernooi (deels) in de offline app gespeeld? Importeer de back-up (Beheer → Back-up exporteren in de offline app). De spelers worden ingeschreven en aanwezig gezet en de stand gaat verder waar de offline app was.</p>
          <div className="row">{importKnop}</div>
        </>
      )}
    </div>
  );
  return (
    <>
      {view === "dash" && <div className="card"><h2>{info.naam}</h2>{stappen}</div>}
      <div className="card">
        <div className="row"><div className="count" data-aanwezig={aanwezig.length}>{aanwezig.length}</div><div>{wie} aanwezig{lijst && <><br /><span className="muted">{weg.length} aangemeld maar nog niet {koppels ? "compleet ingecheckt (beide spelers)" : "ingecheckt"}</span></>}</div></div>
        <p className="hint">Alleen {wie} met de status <b>aanwezig</b> komen in de poules{koppels ? " (een koppel is aanwezig als beide spelers zijn ingecheckt)" : ""}. Inchecken of ter plekke toevoegen doe je bij <Link className="link" href={info.incheckenUrl}>Inchecken</Link>.</p>
        <div className="row" style={{ marginTop: ".6rem" }}>
          <button className="pri big" onClick={sluiten} disabled={aanwezig.length < 4}>Inschrijving sluiten → poule-indeling</button>
          {aanwezig.length < 4 && <span className="muted">Minimaal 4 aanwezige {wie} nodig.</span>}
          <Link className="knop" href={info.incheckenUrl}>Naar inchecken</Link>
        </div>
      </div>
      {view === "reg" && (
        <div className="card">
          <h3>Aanwezig ({aanwezig.length})</h3>
          {!aanwezig.length && <p className="muted">Nog niemand ingecheckt.</p>}
          <ul className="plist">{aanwezig.map((p, i) => <li key={p.persoon_id}><span className="nr">{i + 1}.</span><span className="nm">{p.naam}</span></li>)}</ul>
          {weg.length > 0 && <><h3 style={{ marginTop: "1rem" }}>Nog niet binnen ({weg.length})</h3><p className="muted">{weg.map((p) => p.naam).join(", ")}</p></>}
        </div>
      )}
    </>
  );
}
