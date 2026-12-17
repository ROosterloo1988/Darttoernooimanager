"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import * as D from "@dart/logica";
import * as P from "@dart/logica/poulestand";
import type { Stand, Bord, Afgeleid } from "@dart/logica";
import { useTafel } from "./context";

/* ---------- kleine bouwstenen ---------- */
export function Stepper({ st }: { st: Stand }) {
  const p = D.FASE_NR[st.phase];
  const stappen: [string, string, string][] = [
    ["1", "Inschrijven", st.players.length + " deelnemers"],
    ["2", "Poules", st.pools.length ? st.pools.length + " poules" : "nog indelen"],
    ["3", "Eindstanden", st.pools.length ? st.pools.filter(D.pouleAf).length + "/" + st.pools.length + " afgerond" : "—"],
    ["4", "Knock-out", st.ko ? (D.koKlaar(st) ? "afgerond 🏆" : "bezig") : "—"],
  ];
  return <div className="steps">{stappen.map((s, i) => <div key={i} className={`step ${i < p ? "done" : i === p ? "cur" : ""}`}><b>{s[0]}. {s[1]}</b>{s[2]}</div>)}</div>;
}
function SetRij({ k, label, val, min, max }: { k: "boards" | "minutes"; label: string; val: number; min: number; max: number }) {
  const { doe } = useTafel();
  const stap = (d: number) => {
    const v = Math.max(min, Math.min(max, val + d));
    if (v === val) return;
    doe((k === "boards" ? "Aantal borden: " : "Minuten per wedstrijd: ") + v, (s) => (k === "boards" ? D.bordenZetten(s, v) : (s.settings.minutes = v, true)));
  };
  return (
    <div className="set"><label>{label}</label>
      <div className="stepper">
        <button onClick={() => stap(-1)} disabled={val <= min} aria-label={label + " minder"}>−</button>
        <span data-instelling={k}>{val}</span>
        <button onClick={() => stap(1)} disabled={val >= max} aria-label={label + " meer"}>+</button>
      </div>
    </div>
  );
}
export { SetRij };
export function DoorgangInstellingen() {
  const { st, doe } = useTafel();
  const s = st.settings;
  return (
    <>
      <div className="set"><label htmlFor="wCount">Naar winnaarsronde</label>
        <select id="wCount" value={s.wCount} onChange={(e) => { const v = +e.target.value; doe("Winnaarsronde: plaats 1 t/m " + v, (x) => { x.settings.wCount = v; }); }}>
          {[1, 2, 3, 4].map((v) => <option key={v} value={v}>Plaats 1 t/m {v}</option>)}
        </select>
      </div>
      <div className="set"><label htmlFor="lCount">Naar verliezersronde</label>
        <select id="lCount" value={s.lCount} onChange={(e) => { const v = +e.target.value; doe("Verliezersronde: " + (v < 0 ? "alle overige" : v), (x) => { x.settings.lCount = v; }); }}>
          {([[0, "Geen verliezersronde"], [1, "1 plek"], [2, "2 plekken"], [3, "3 plekken"], [4, "4 plekken"], [-1, "Alle overige spelers"]] as [number, string][]).map(([v, t]) =>
            <option key={v} value={v}>{t + (v > 0 ? " (plaats " + (s.wCount + 1) + (v > 1 ? " t/m " + (s.wCount + v) : "") + ")" : "")}</option>)}
        </select>
      </div>
      <PerGrootte />
      <div className="set"><label>Winnaarsronde aanvullen</label>
        <button className={s.aanvullen ? "on" : ""} data-aanvullen={s.aanvullen ? "aan" : "uit"}
          onClick={() => doe("Winnaarsronde aanvullen: " + (s.aanvullen ? "uit" : "aan"), (x) => { if (x.settings.aanvullen) { delete x.settings.aanvullen; delete x.settings.aanvulKeuze; } else x.settings.aanvullen = true; })}>
          {s.aanvullen ? "Aan: tot 4/8/16/32 met de beste volgende nummers" : "Uit: lege plekken worden vrijlotingen"}
        </button>
      </div>
    </>
  );
}
/** v2: per poulegrootte een eigen aantal naar de winnaarsronde (bijv. poule van 5: plaats 1 t/m 3). */
function PerGrootte() {
  const { st, doe } = useTafel();
  const s = st.settings, per = s.doorPerGrootte ?? {};
  const grootten = st.pools.length ? [...new Set(st.pools.map((p) => p.players.length))].sort((a, b) => a - b)
    : st.plan?.sizes?.length ? [...new Set(st.plan.sizes)].sort((a, b) => a - b) : [3, 4, 5, 6];
  const zet = (g: number, v: number | null) => doe(`Poule van ${g}: ` + (v == null ? "zoals standaard" : `plaats 1 t/m ${v} naar de winnaarsronde`), (x) => {
    const n = { ...(x.settings.doorPerGrootte ?? {}) };
    if (v == null) delete n[String(g)]; else n[String(g)] = v;
    if (Object.keys(n).length) x.settings.doorPerGrootte = n; else delete x.settings.doorPerGrootte;
  });
  return (
    <div className="set"><label>Per poulegrootte</label>
      <div className="row">
        {grootten.map((g) => (
          <label key={g} className="muted">Poule van {g}:{" "}
            <select data-per-grootte={g} value={per[String(g)] ?? ""} onChange={(e) => zet(g, e.target.value === "" ? null : +e.target.value)}>
              <option value="">zoals hierboven</option>
              {Array.from({ length: Math.max(1, g - 1) }, (_, i) => i + 1).map((v) => <option key={v} value={v}>plaats 1 t/m {v}</option>)}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}
export function KoPast({ naam, info }: { naam: string; info: ReturnType<typeof D.bracketInfo> }) {
  if (info.M === 0) return <li className="muted">{naam}: geen spelers</li>;
  if (info.M === 1) return <li className="fit-matig">{naam}: maar 1 speler</li>;
  const t = info.byes === 0 ? "past precies, geen vrijlotingen" : info.byes + " vrijloting" + (info.byes > 1 ? "en" : "");
  return <li className={"fit-" + info.fit}>{naam}: {info.M} spelers → {info.size}-schema, {t}</li>;
}

/* ---------- OVERZICHT ---------- */
export function Overzicht() {
  const { st, ga, zetUi, info, vraag, afronden } = useTafel();
  const s = st;
  const open = s.pools.filter((p) => !D.pouleAf(p));
  const res = s.ko ? D.koResolve(s) : null;
  const klaar = s.phase === "knockout" && D.koKlaar(s);
  const rondAf = async () => {
    const ok = await vraag(info.status === "afgerond" ? "Resultaten opnieuw vastleggen?" : "Toernooi afronden?", (
      <><p>De eindstanden (poules, winnaars- en verliezersronde) worden opgeslagen in de historie en bij de spelers.</p><p>Het toernooi krijgt de status <b>Afgerond</b>. Corrigeren kan daarna nog: leg de resultaten dan opnieuw vast.</p></>
    ), [{ label: "Annuleren", value: false }, { label: info.status === "afgerond" ? "Opnieuw vastleggen" : "Afronden", value: true, cls: "pri" }]);
    if (ok) await afronden();
  };
  return (
    <>
      <div className="card"><h2>{s.name}</h2><Stepper st={s} /></div>
      {s.phase === "pools" && (
        <div className="card">
          <p className="big">Inschrijving gesloten met <b>{s.players.length}</b> deelnemers.</p>
          <p>{s.plan ? "Poule-indeling gekozen – controleer en zet hem vast." : "Kies een poule-indeling."}</p>
          <button className="pri big" onClick={() => ga("pools")}>Naar poules</button>
        </div>
      )}
      {s.phase === "poolplay" && (
        <>
          <div className="card"><h3>Borden (poulefase)</h3>
            <div className="boards">
              {D.range(s.settings.boards).map((i) => {
                const n = i + 1, ps = s.pools.filter((p) => p.board === n), cur = ps.find((p) => !D.pouleAf(p));
                const cls = !ps.length ? "free off" : cur ? "playing" : "free";
                return (
                  <div key={n} className={"bcard " + cls}><div className="bn">Bord {n}</div>
                    {!ps.length ? <div className="muted">Geen poule</div> : cur ? (
                      <><div className="pill busy">Bezig</div><div className="vs">Poule {cur.name}</div><div className="muted">Daarna: {ps.filter((p) => !D.pouleAf(p) && p !== cur).map((p) => "Poule " + p.name).join(", ") || "—"}</div></>
                    ) : <><div className="pill ok">Vrij</div><div className="muted">Poules klaar: {ps.map((p) => p.name).join(", ")}</div></>}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="card"><h3>Open poules ({open.length} van {s.pools.length})</h3>
            {open.length ? <div className="row">{open.map((p) => <button key={p.name} onClick={() => ga("rank")}>Poule {p.name} · bord {p.board}</button>)}</div>
              : <><p className="ok">Alle poules zijn afgerond! Ga naar Knock-out om het schema te maken.</p><button className="pri big" onClick={() => ga("ko")}>Naar knock-out →</button></>}
          </div>
        </>
      )}
      {s.phase === "knockout" && s.ko && res && (
        <>
          {klaar && (
            <div className="card check">
              <h3>🏆 Alle wedstrijden zijn gespeeld</h3>
              <p>{info.status === "afgerond" ? "De resultaten staan in de historie. Iets gecorrigeerd? Leg ze dan opnieuw vast." : "Rond het toernooi af om de eindstanden in de historie en bij de spelers te zetten."}</p>
              <div className="row">
                <button className="pri big" onClick={rondAf} data-afronden>{info.status === "afgerond" ? "Resultaten opnieuw vastleggen" : "Toernooi afronden → historie"}</button>
                {info.status === "afgerond" && <Link className="knop" href={`/historie/${info.id}`}>Bekijk in de historie</Link>}
              </div>
            </div>
          )}
          <div className="card"><h3>Borden</h3><div className="boards">{s.ko.boards.map((b) => <BordKaart key={b.n} b={b} res={res} />)}</div></div>
          <div className="card"><h3>Lopende rondes</h3>
            <div className="grid">
              {(["W", "L"] as const).map((k) => {
                const bs = D.koBracketState(s, res, k); if (!bs) return null;
                const pct = bs.total ? Math.round(100 * bs.played / bs.total) : 100;
                return (
                  <div key={k}><h4>{D.schemaTitel(k)}</h4>
                    {bs.champion && bs.done ? <div className="champ">🏆 Winnaar: <b>{D.spelerNaam(s, bs.champion)}</b></div> : <p>Huidige ronde: <b>{bs.current || "—"}</b></p>}
                    <div className="progress"><div style={{ width: pct + "%" }} /></div>
                    <p className="muted">{bs.played} van {bs.total} wedstrijden gespeeld</p>
                    <button onClick={() => zetUi({ koTab: k, view: "ko" })}>Schema bekijken</button>
                  </div>
                );
              })}
            </div>
            {(() => { const q = res.list.filter((d) => d.status === "gereed").length; return q ? <p className="warn">{q} wedstrijd(en) wachten op een vrij bord.</p> : null; })()}
          </div>
        </>
      )}
    </>
  );
}
function BordKaart({ b, res }: { b: Bord; res: Afgeleid }) {
  const { st, doe, zetUi } = useTafel();
  if (b.off) return (
    <button className="bcard off" onClick={() => doe("Bord " + b.n + " weer in gebruik", (s) => { s.ko!.boards.find((y) => y.n === b.n)!.off = false; })}>
      <div className="bn">Bord {b.n}</div><div className="pill bad">Buiten gebruik</div><div className="muted">Tik om weer in gebruik te nemen</div>
    </button>
  );
  if (!b.matchId) {
    const l = D.lastLoser(res, b);
    return <div className="bcard free" data-bord={b.n}><div className="bn">Bord {b.n}</div><div className="pill ok">Vrij</div><div className="muted" style={{ marginTop: ".4rem" }}>{l ? "Laatste verliezer: " + D.spelerNaam(st, l) : "Nog geen wedstrijd gespeeld"}</div></div>;
  }
  const d = res.map[b.matchId], m = d.meta;
  const cls = m.playing ? "playing" : m.slip ? "written" : "assigned";
  return (
    <button className={"bcard " + cls} data-bord={b.n} onClick={() => zetUi({ modal: { t: "match", id: d.id } })}>
      <div className="bn">Bord {b.n}</div>
      {m.playing ? <span className="pill busy">Bezig</span> : m.slip ? <span className="pill blue">Briefje geschreven</span> : <span className="pill blue">Klaar om te beginnen</span>}
      <div className="vs">{D.spelerNaam(st, d.players[0])} <span className="muted">vs</span> {D.spelerNaam(st, d.players[1])}</div>
      <div className="muted">{D.wedstrijdLabel(d)}</div>
      <div>Teller: <b>{D.tellerNaam(st, m.teller)}</b></div>
    </button>
  );
}

/* ---------- DEELNEMERS ---------- */
export function Deelnemers() {
  const { st, doe, vraag, heropenen, info } = useTafel();
  const dubbel: Record<string, number> = {};
  st.players.forEach((p) => { const k = D.normNaam(p.name); dubbel[k] = (dubbel[k] || 0) + 1; });
  const hernoem = async (id: string) => {
    const p = st.players.find((x) => x.id === id); if (!p) return;
    const ok = await vraag("Naam wijzigen", (
      <><p className="hint">Geldt voor de briefjes en schema&apos;s van dit toernooi. De vaste naam van de speler wijzig je bij Spelers.</p><input id="nieuweNaam" defaultValue={p.name} maxLength={80} autoComplete="off" autoFocus /></>
    ), [{ label: "Annuleren", value: false }, { label: "Opslaan", value: true, cls: "pri" }]);
    if (!ok) return;
    const v = ((document.getElementById("nieuweNaam") as HTMLInputElement | null)?.value ?? "").trim().replace(/\s+/g, " ");
    if (!v || v === p.name) return;
    doe("Naam gewijzigd: " + p.name + " → " + v, (s) => { s.players.find((x) => x.id === id)!.name = v; });
  };
  const heropen = async () => {
    const ok = await vraag("Inschrijving heropenen?", <p>De poule-indeling wordt verwijderd. Daarna kun je nog spelers inchecken en de inschrijving opnieuw sluiten. (Dit kan ongedaan gemaakt worden.)</p>,
      [{ label: "Annuleren", value: false }, { label: "Heropenen", value: true, cls: "pri" }]);
    if (ok) heropenen();
  };
  return (
    <>
      <div className="card"><h2>Deelnemers</h2>
        <p className="warn">De inschrijving is gesloten. Namen wijzigen kan nog wel.</p>
        {st.phase === "pools" && <div className="row"><button onClick={heropen}>Inschrijving heropenen</button><span className="hint">Nog iemand ingecheckt? Heropen de inschrijving en sluit hem opnieuw (<Link className="link" href={info.incheckenUrl}>Inchecken</Link>).</span></div>}
      </div>
      <div className="card">
        <div className="row"><div className="count">{st.players.length}</div><div>deelnemers{Object.values(dubbel).some((c) => c > 1) && <><br /><span className="warn">⚠ Er staan dubbele namen op de lijst</span></>}</div></div>
        <ul className="plist">
          {st.players.map((p, i) => (
            <li key={p.id}><span className="nr">{i + 1}.</span><span className="nm">{p.name}{dubbel[D.normNaam(p.name)] > 1 && <> <span className="pill open">dubbel</span></>}</span><button onClick={() => hernoem(p.id)}>Bewerken</button></li>
          ))}
        </ul>
      </div>
    </>
  );
}

/* ---------- POULES ---------- */
export function Schema({ ingeklapt }: { ingeklapt: boolean }) {
  const { st } = useTafel();
  const inhoud = (
    <div className="card"><h3>Speelvolgorde per poule (voor de briefjes)</h3>
      <div className="grid">
        {st.pools.map((p) => (
          <div key={p.name} className="sched"><h4>Poule {p.name} — Bord {p.board}{D.pouleAf(p) && <> <span className="pill ok">afgerond</span></>}</h4>
            <ol>{P.pouleWedstrijden(p).map((m) => <li key={m.nr} data-schema-uitslag={m.uitslag ? P.uitslagTekst(m.uitslag, m.a) : undefined}><b>{D.spelerNaam(st, m.a)}</b> – <b>{D.spelerNaam(st, m.b)}</b> {m.uitslag
              ? <span className="pill ok">{P.uitslagTekst(m.uitslag, m.a)}</span>
              : <span className="tl">· Teller: {m.teller ? D.spelerNaam(st, m.teller) : "iemand van buiten de poule"}</span>}</li>)}</ol>
          </div>
        ))}
      </div>
    </div>
  );
  return ingeklapt ? <details><summary className="hint" style={{ padding: ".6rem 0", minHeight: 48 }}>Speelvolgorde en tellers tonen</summary>{inhoud}</details> : inhoud;
}

export function Poules() {
  const { st, doe, ui, zetUi, vraag, melding, heropenen } = useTafel();
  const s = st, set = s.settings;
  const sleep = useRef<{ pid: string; x: number; y: number; el: HTMLElement; aan: boolean; ghost: HTMLElement | null } | null>(null);
  const onderdruk = useRef(false);
  const naam = (id: string) => D.spelerNaam(s, id);

  const verplaats = (pid: string, naar: number) => {
    zetUi({ sel: null });
    const van = D.pouleVan(s, pid);
    if (van < 0 || van === naar) return;
    if (s.pools[van].players.length <= 2) { melding("Een poule moet minstens 2 spelers houden."); return; }
    doe(naam(pid) + " naar poule " + s.pools[naar].name, (x) => D.spelerVerplaatsen(x, pid, naar));
  };
  const wissel = (a: string, b: string) => {
    zetUi({ sel: null });
    if (D.pouleVan(s, a) === D.pouleVan(s, b)) return;
    doe(naam(a) + " ⇄ " + naam(b), (x) => D.spelersWisselen(x, a, b));
  };
  const chip = (pid: string) => {
    if (onderdruk.current) { onderdruk.current = false; return; }
    if (s.phase !== "pools") return;
    if (ui.sel === pid) zetUi({ sel: null });
    else if (ui.sel && D.pouleVan(s, ui.sel) !== D.pouleVan(s, pid)) wissel(ui.sel, pid);
    else zetUi({ sel: pid });
  };

  // slepen van spelers tussen poules (zoals in de offline app)
  const acties = useRef({ verplaats, wissel });
  useEffect(() => { acties.current = { verplaats, wissel }; });
  useEffect(() => {
    const weg = () => document.querySelectorAll(".drop-hover").forEach((x) => x.classList.remove("drop-hover"));
    const move = (e: PointerEvent) => {
      const d = sleep.current; if (!d) return;
      if (!d.aan) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) return;
        d.aan = true; const g = d.el.cloneNode(true) as HTMLElement; g.classList.add("ghost"); d.el.closest(".tafel")!.appendChild(g); d.ghost = g; d.el.classList.add("dragging");
      }
      d.ghost!.style.left = e.clientX + "px"; d.ghost!.style.top = e.clientY + "px";
      weg();
      const t = document.elementFromPoint(e.clientX, e.clientY);
      const tc = t && ((t.closest(".chip[data-pid]") as HTMLElement | null) || (t.closest("[data-pooldrop]") as HTMLElement | null));
      if (tc && tc !== d.el) tc.classList.add("drop-hover");
    };
    const up = (e: PointerEvent) => {
      const d = sleep.current; sleep.current = null;
      if (!d || !d.aan) return;
      d.ghost?.remove(); d.el.classList.remove("dragging"); weg(); onderdruk.current = true;
      setTimeout(() => { onderdruk.current = false; }, 50);
      const t = document.elementFromPoint(e.clientX, e.clientY);
      const c = t?.closest(".chip[data-pid]") as HTMLElement | null, pool = t?.closest("[data-pooldrop]") as HTMLElement | null;
      if (c && c.dataset.pid !== d.pid) acties.current.wissel(d.pid, c.dataset.pid!);
      else if (pool) acties.current.verplaats(d.pid, +pool.dataset.pooldrop!);
    };
    const annuleer = () => { const d = sleep.current; if (d) { d.ghost?.remove(); d.el.classList.remove("dragging"); weg(); sleep.current = null; } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", annuleer);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", annuleer); };
  }, []);

  if (s.phase === "pools") {
    const heropen = async () => {
      const ok = await vraag("Inschrijving heropenen?", <p>De poule-indeling wordt verwijderd.</p>, [{ label: "Annuleren", value: false }, { label: "Heropenen", value: true, cls: "pri" }]);
      if (ok) heropenen();
    };
    const instellingen = (
      <div className="card noprint"><h2>Poule-indeling</h2>
        <div className="sets"><SetRij k="boards" label="Aantal beschikbare dartborden" val={set.boards} min={1} max={40} /><SetRij k="minutes" label="Gemiddelde duur per wedstrijd (min)" val={set.minutes} min={3} max={60} /><DoorgangInstellingen /></div>
        <div className="row" style={{ marginTop: ".8rem" }}><button onClick={heropen}>← Inschrijving heropenen</button></div>
      </div>
    );
    if (!s.plan) {
      const props = D.proposals(s.players.length, set.boards, set.minutes, set.wCount, set.lCount, [set.thirdW, set.thirdL], { doorPerGrootte: set.doorPerGrootte, aanvullen: set.aanvullen });
      const getoond = ui.showAll ? props : props.slice(0, 5);
      const snelst = Math.min(...props.map((p) => p.poolMin + p.koMin));
      return (
        <>
          {instellingen}
          <h2>Voorstellen voor {s.players.length} deelnemers op {set.boards} bord{set.boards > 1 ? "en" : ""}</h2>
          <div className="grid">
            {getoond.map((p, i) => (
              <div key={p.key} className={"prop " + (i === 0 ? "best" : "")} data-voorstel={p.key}>
                <div className="tagrow">
                  {i === 0 && <span className="pill ok">Aanbevolen</span>}
                  {p.poolMin + p.koMin === snelst && <span className="pill blue">Snelst</span>}
                  {p.wInfo.byes === 0 && p.lInfo.byes === 0 && p.W >= 2 && <span className="pill ok">Past perfect op knock-out</span>}
                  {p.small && <span className="pill open">Kleine poule(s)</span>}
                </div>
                <h3>{p.P} poule{p.P > 1 ? "s" : ""}</h3>
                <div className="big"><b>{D.describeSizes(p.sizes)}</b></div>
                <ul>
                  <li>Wedstrijden: {[...new Set(p.sizes)].map((sz) => D.rr(sz) + " per poule van " + sz).join(", ")} — <b>totaal {p.total}</b></li>
                  <li>Borden: {p.ppbMin === p.ppbMax ? p.ppbMin : p.ppbMin + "–" + p.ppbMax} poule{p.ppbMax > 1 ? "s" : ""} per bord ({p.boardsUsed} van {set.boards} borden in gebruik)</li>
                  <li>Geschatte duur: poules ±{D.fmtMin(p.poolMin)}, knock-out ±{D.fmtMin(p.koMin)} → <b>totaal ±{D.fmtMin(p.poolMin + p.koMin)}</b></li>
                  <KoPast naam="Winnaarsronde" info={p.wInfo} />
                  {set.lCount !== 0 && <KoPast naam="Verliezersronde" info={p.lInfo} />}
                </ul>
                <div className="spacer" />
                <button className="pri" onClick={() => { doe("Voorstel gekozen: " + D.describeSizes(p.sizes), (x) => { x.plan = { sizes: p.sizes }; D.poulesLoten(x, p.sizes); }); window.scrollTo(0, 0); }}>Kies dit voorstel</button>
              </div>
            ))}
          </div>
          {props.length > 5 && <div className="row" style={{ marginTop: "1rem" }}><button onClick={() => zetUi({ showAll: !ui.showAll })}>{ui.showAll ? "Minder voorstellen tonen" : "Alle " + props.length + " voorstellen tonen"}</button></div>}
        </>
      );
    }
    const selPool = ui.sel ? D.pouleVan(s, ui.sel) : -1;
    return (
      <>
        {instellingen}
        <div className="card noprint">
          <div className="row"><h2 style={{ margin: 0 }}>{D.describeSizes(s.pools.map((p) => p.players.length))}</h2><div className="spacer" />
            <button onClick={() => doe("Opnieuw geloot", (x) => D.poulesLoten(x, x.plan!.sizes))}>🎲 Opnieuw loten</button>
            <button onClick={() => doe("Ander voorstel kiezen", (x) => { x.plan = null; x.pools = []; })}>Ander voorstel kiezen</button>
          </div>
          <p className="hint">Verplaatsen: sleep een speler naar een andere poule, óf tik een speler aan en tik daarna op een andere poule (verplaatsen) of een andere speler (wisselen).</p>
          {ui.sel && <p className="warn">Geselecteerd: <b>{naam(ui.sel)}</b> – tik op een poule of een speler. <button onClick={() => zetUi({ sel: null })}>Annuleren</button></p>}
        </div>
        <div className="grid noprint">
          {s.pools.map((p, i) => (
            <div key={p.name} className={"card pool " + (ui.sel && selPool !== i ? "target" : "")} data-pooldrop={i} data-poule={p.name}
              onClick={(e) => { if (ui.sel && !(e.target as HTMLElement).closest("button,select")) verplaats(ui.sel, i); }}>
              <div className="poolh"><h3>Poule {p.name}</h3><span className="muted">{p.players.length} spelers · {D.rr(p.players.length)} wedstr.</span><div className="spacer" />
                <select aria-label="Bord" value={p.board} onChange={(e) => { const v = +e.target.value; doe("Poule " + p.name + " naar bord " + v, (x) => { x.pools[i].board = v; }); }}>
                  {D.range(set.boards).map((b) => <option key={b} value={b + 1}>Bord {b + 1}</option>)}
                </select>
              </div>
              <div className="chips">
                {p.players.map((pid) => (
                  <button key={pid} className={"chip " + (ui.sel === pid ? "sel" : "")} data-pid={pid}
                    onPointerDown={(e) => { sleep.current = { pid, x: e.clientX, y: e.clientY, el: e.currentTarget, aan: false, ghost: null }; }}
                    onClick={() => chip(pid)}>{naam(pid)}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="card noprint"><div className="row">
          <button className="pri big" onClick={() => {
            if (s.pools.some((p) => p.players.length < 2)) { melding("Elke poule moet minstens 2 spelers hebben."); return; }
            doe("Poule-indeling vastgezet", (x) => { x.phase = "poolplay"; }, { ok: "Indeling vastgezet. Schrijf de briefjes en vul daarna de eindstanden in." });
          }}>✔ Indeling vastzetten en starten</button>
          <span className="muted">Daarna kun je de briefjes schrijven en de eindstanden invoeren.</span>
        </div></div>
        <Schema ingeklapt />
      </>
    );
  }
  const open = (doc: string) => zetUi({ preview: { doc, arg: "all" }, view: "print" });
  return (
    <>
      <div className="card noprint">
        <div className="row"><h2 style={{ margin: 0 }}>Poules en speelvolgorde</h2><div className="spacer" />
          <button onClick={() => open("poolSlips")}>🖨 Briefjes afdrukken</button>
          <button onClick={() => open("poolSheets")}>🖨 Poulebladen</button>
          {s.phase === "poolplay" && <button onClick={async () => {
            const ok = await vraag("Indeling aanpassen?", <p>Je kunt weer spelers verplaatsen. Van poules die je wijzigt wordt de ingevulde eindstand gewist.</p>, [{ label: "Annuleren", value: false }, { label: "Aanpassen", value: true, cls: "pri" }]);
            if (ok) doe("Indeling aanpassen", (x) => { x.phase = "pools"; });
          }}>Indeling aanpassen</button>}
        </div>
        <p className="hint">Per wedstrijd staat de teller erbij: een speler uit dezelfde poule die die wedstrijd niet speelt (eerlijk verdeeld).</p>
      </div>
      <Schema ingeklapt={false} />
    </>
  );
}

/* ---------- EINDSTANDEN ---------- */
export function Eindstanden() {
  const { st, doe, ga } = useTafel();
  const s = st, locked = s.phase === "knockout", af = s.pools.filter(D.pouleAf).length, open = s.pools.filter((p) => !D.pouleAf(p));
  const heeftUitslagen = s.pools.some((p) => p.uitslagen && Object.keys(p.uitslagen).length > 0);
  const naam = (id: string) => D.spelerNaam(s, id);
  const tik = (i: number, pid: string) => {
    const p = s.pools[i]; if (s.phase !== "poolplay") return;
    const k = p.ranking.indexOf(pid);
    if (k >= 0) { doe(naam(pid) + " teruggezet (poule " + p.name + ")", (x) => D.plaatsTikkenHandmatig(x, i, pid)); return; }
    const na = structuredClone(p); na.ranking.push(pid);
    if (na.ranking.length === na.players.length - 1) na.ranking.push(na.players.find((x) => !na.ranking.includes(x))!);
    const klaar = D.pouleAf(na);
    doe((p.ranking.length + 1) + "e plaats poule " + p.name + ": " + naam(pid), (x) => D.plaatsTikkenHandmatig(x, i, pid),
      klaar ? { ok: "Poule " + p.name + " afgerond: " + na.ranking.map((x, n) => (n + 1) + ". " + naam(x)).join(", "), metOngedaan: true } : undefined);
  };
  return (
    <>
      <div className="card"><h2>Poule-eindstanden</h2>
        <p className="big">{af} van {s.pools.length} poules afgerond</p>
        <div className="progress"><div style={{ width: (s.pools.length ? 100 * af / s.pools.length : 0) + "%" }} /></div>
        {open.length ? <p>Nog open: {open.map((p) => <span key={p.name} className="pill open" style={{ marginRight: ".3rem" }}>Poule {p.name}</span>)}</p> : <p className="ok">Alle poules zijn afgerond.</p>}
        {locked ? <p className="warn">De eindstanden zijn vergrendeld omdat het knock-outschema al gemaakt is. Verwijder eerst het schema (tab Knock-out) om iets te wijzigen.</p>
          : <p className="hint">Tik de spelers per poule aan in volgorde van eindstand: eerst de 1e, dan de 2e, enz. De laatste plek wordt automatisch ingevuld. Verkeerd getikt? Tik de speler nogmaals aan om hem terug te zetten.
            {heeftUitslagen && " Poules die op de tablet gespeeld worden, krijgen hun eindstand vanzelf zodra alle wedstrijden bevestigd zijn. Aantikken gaat daar altijd voor."}</p>}
        {heeftUitslagen && <Tiebreakers />}
      </div>
      <div className="grid">
        {s.pools.map((p, i) => {
          const d = D.pouleAf(p), over = p.players.length - p.ranking.length;
          return (
            <div key={p.name} className={"card pool " + (d ? "done" : "")} data-eindstand={p.name}>
              <div className="poolh"><h3>Poule {p.name}</h3><span className="muted">Bord {p.board}</span><div className="spacer" />
                {d ? <span className="pill ok">Afgerond ✓</span> : <span className="pill open">Open – nog {over} plek{over > 1 ? "ken" : ""}</span>}</div>
              <div className="rankbtns">
                {p.players.map((pid) => { const k = p.ranking.indexOf(pid); return (
                  <button key={pid} className={"rk " + (k >= 0 ? "placed" : "")} disabled={locked} onClick={() => tik(i, pid)}>
                    <span className="pos">{k >= 0 ? (k + 1) + "e" : "?"}</span><span>{naam(pid)}</span>
                  </button>
                ); })}
              </div>
              {p.ranking.length > 0 && <div className="rankline">{p.ranking.map((pid, k) => (k + 1) + ". " + naam(pid)).join(" · ")}</div>}
              {!locked && p.ranking.length > 0 && <div className="row" style={{ marginTop: ".6rem" }}><button onClick={() => doe("Eindstand poule " + p.name + " gewist", (x) => { x.pools[i].ranking = []; x.pools[i].rankingBron = "handmatig"; })}>Wissen</button></div>}
              <PouleUitslagen st={s} i={i} locked={locked} />
            </div>
          );
        })}
      </div>
      {!open.length && s.phase === "poolplay" && <div className="card"><button className="pri big" onClick={() => ga("ko")}>Naar knock-out indeling →</button></div>}
    </>
  );
}

/* ---------- POULES MET UITSLAGEN (v2: scoren op de tablet) ---------- */
function PouleUitslagen({ st, i, locked }: { st: Stand; i: number; locked: boolean }) {
  const { doe } = useTafel();
  const p = st.pools[i];
  if (!p.uitslagen || Object.keys(p.uitslagen).length === 0) return null;
  const ps = P.pouleStand(p, P.tiebreakersVan(st));
  const naam = (id: string) => D.spelerNaam(st, id);
  const handmatig = p.rankingBron === "handmatig";
  return (
    <div className="poulestand" data-poulestand={p.name}>
      <p className="muted" style={{ margin: ".8rem 0 .3rem" }}>
        Stand uit de tablet: {ps.gespeeld} van {ps.totaal} wedstrijden gespeeld
        {D.pouleAf(p) && <> · eindstand <span className={"pill " + (handmatig ? "blue" : "ok")} data-bron={handmatig ? "handmatig" : "auto"}>{handmatig ? "handmatig" : "automatisch"}</span></>}
      </p>
      <div style={{ overflowX: "auto" }}><table className="pstand">
        <thead><tr><th>#</th><th>Speler</th><th>W</th><th>V</th><th title="Legsaldo (voor–tegen)">Saldo</th><th>Gem.</th></tr></thead>
        <tbody>
          {ps.rijen.map((r) => (
            <tr key={r.id}><td>{r.plek}</td><td>{naam(r.id)}</td><td>{r.gewonnen}</td><td>{r.verloren}</td>
              <td title={`${r.legsVoor}–${r.legsTegen} in legs`}>{r.saldo > 0 ? "+" + r.saldo : r.saldo}</td><td>{r.gemiddelde?.toFixed(1) ?? "–"}</td></tr>
          ))}
        </tbody>
      </table></div>
      {ps.compleet && ps.gelijk.length > 0 && !D.pouleAf(p) && (
        <p className="warn" data-gelijk>Gelijke stand tussen {ps.gelijk.map((g) => g.map(naam).join(" en ")).join("; ")}. Tik de eindstand hierboven aan.</p>
      )}
      {!locked && handmatig && ps.compleet && ps.gelijk.length === 0 && (
        <div className="row" style={{ marginTop: ".6rem" }}>
          <button data-auto-stand onClick={() => doe("Automatische eindstand poule " + p.name, (x) => P.pouleAutoStand(x, i, true))}>Automatische stand gebruiken</button>
        </div>
      )}
    </div>
  );
}

function Tiebreakers() {
  const { st, doe } = useTafel();
  const huidig = P.tiebreakersVan(st);
  const opties: P.Tiebreaker[] = ["saldo", "onderling", "gemiddelde", "legs"];
  const zet = (k: number, v: P.Tiebreaker) => {
    const nieuw = [...huidig];
    const oud = nieuw.indexOf(v);
    if (oud >= 0) nieuw[oud] = nieuw[k];
    nieuw[k] = v;
    doe("Volgorde bij gelijke punten: " + nieuw.map((x) => P.TIEBREAKER_LABEL[x].toLowerCase()).join(", "), (x) => P.tiebreakersZetten(x, nieuw));
  };
  return (
    <div style={{ marginTop: ".8rem" }} data-tiebreakers>
      <p className="muted" style={{ margin: "0 0 .3rem" }}>Bij gelijke punten (gewonnen wedstrijden) beslist:</p>
      <div className="row">
        {huidig.map((t, k) => (
          <select key={k} value={t} aria-label={`Tiebreaker ${k + 1}`} onChange={(e) => zet(k, e.target.value as P.Tiebreaker)} data-tiebreaker={k + 1}>
            {opties.map((o) => <option key={o} value={o}>{k + 1}. {P.TIEBREAKER_LABEL[o]}</option>)}
          </select>
        ))}
      </div>
    </div>
  );
}
