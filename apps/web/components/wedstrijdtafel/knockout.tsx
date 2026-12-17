"use client";
import * as D from "@dart/logica";
import type { Wedstrijd, SchemaKey, Afgeleid, Stand } from "@dart/logica";
import { useTafel } from "./context";
import { deelnemerSterkte } from "@dart/logica/poulestand";
import { DoorgangInstellingen, KoPast, SetRij, Schema } from "./weergaven";

const naamVan = (st: Stand) => (id: string | null | undefined) => D.spelerNaam(st, id);

/* ---------- winnaar kiezen (met bevestiging bij wijzigen) ---------- */
function useWinnaar() {
  const { st, doe, zetUi, melding, vraag } = useTafel();
  const pname = naamVan(st);
  return async (id: string, pid: string, uitVenster: boolean) => {
    const res = D.koResolve(st), d = res.map[id];
    if (!d || !d.ready) { melding("Deze wedstrijd wacht nog op spelers."); return; }
    if (!d.winner) {
      if (uitVenster) zetUi({ modal: null });
      doe("Winnaar " + pname(pid) + " (" + D.wedstrijdLabel(d) + ")", (s) => D.koSetWinner(s, id, pid),
        { ok: pname(pid) + " wint – " + pname(d.players.find((x) => x !== pid)) + " is uitgeschakeld", metOngedaan: true });
      return;
    }
    if (d.winner === pid) { if (!uitVenster) zetUi({ modal: { t: "match", id } }); return; }
    if (!D.koCanEdit(res, d)) { melding("Wijzigen kan niet meer: de volgende wedstrijd is al gespeeld. Wis eerst die uitslag."); return; }
    const ok = await vraag("Winnaar wijzigen?", <><p>{D.wedstrijdLabel(d)}</p><p>Winnaar wijzigen van <b>{pname(d.winner)}</b> naar <b>{pname(pid)}</b>?</p></>,
      [{ label: "Annuleren", value: false }, { label: "Ja, wijzigen", value: true, cls: "pri" }]);
    if (!ok) return;
    zetUi({ modal: null });
    doe("Winnaar gewijzigd naar " + pname(pid), (s) => D.koSetWinner(s, id, pid), { ok: "Winnaar gewijzigd naar " + pname(pid), metOngedaan: true });
  };
}

/* ---------- winnaarsronde aanvullen: de tafel kiest (v2) ---------- */
function AanvulKeuze({ kiezen }: { kiezen: { aantal: number; kandidaten: D.Deelname[] } }) {
  const { st, doe } = useTafel();
  const gekozen = (st.settings.aanvulKeuze ?? []).filter((id) => kiezen.kandidaten.some((d) => d.pid === id));
  const wissel = (id: string) => doe("Aanvuller " + (gekozen.includes(id) ? "weg: " : "gekozen: ") + D.spelerNaam(st, id), (x) => {
    const nu = (x.settings.aanvulKeuze ?? []).filter((k) => kiezen.kandidaten.some((d) => d.pid === k));
    if (nu.includes(id)) x.settings.aanvulKeuze = nu.filter((k) => k !== id);
    else if (nu.length < kiezen.aantal) x.settings.aanvulKeuze = [...nu, id];
    else return "Je hebt er al " + kiezen.aantal + " gekozen. Tik eerst een gekozen speler weg.";
  });
  return (
    <div className={gekozen.length === kiezen.aantal ? "hint" : "warn"} data-aanvul-keuze={gekozen.length === kiezen.aantal ? "klaar" : "open"}>
      <p><b>Kies {kiezen.aantal} van deze {kiezen.kandidaten.length} spelers</b> om de winnaarsronde aan te vullen ({gekozen.length}/{kiezen.aantal} gekozen).
        {" "}Er zijn geen (of gelijke) uitslagen om ze te vergelijken; de anderen gaan naar de verliezersronde als die er is.</p>
      <div className="row">
        {kiezen.kandidaten.map((d) => (
          <button key={d.pid} className={gekozen.includes(d.pid) ? "on" : ""} data-kandidaat={d.pid} onClick={() => wissel(d.pid)}>
            {D.spelerNaam(st, d.pid)} <span className="muted">nr {d.place}, poule {st.pools[d.pool].name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- KNOCK-OUT ---------- */
export function KnockOut() {
  const { st, doe, ui, zetUi, ga, vraag, melding } = useTafel();
  const s = st, set = s.settings;
  if (s.phase === "poolplay") {
    const open = s.pools.filter((p) => !D.pouleAf(p));
    const { W, L: Lq, aangevuld } = D.doorgangAantallen(s.pools.map((p) => p.players.length), set.wCount, set.lCount, { doorPerGrootte: set.doorPerGrootte, aanvullen: set.aanvullen });
    const q = open.length === 0 && set.aanvullen ? D.doorgang(s, deelnemerSterkte(s.pools)) : null;
    return (
      <div className="card"><h2>Knock-out indeling</h2>
        <div className="sets">
          <DoorgangInstellingen />
          <SetRij k="boards" label="Aantal borden" val={set.boards} min={1} max={40} />
          <div className="set"><label>Wedstrijd om 3e/4e plaats</label>
            <div className="row">
              <button className={set.thirdW ? "on" : ""} onClick={() => doe("3e/4e plaats winnaars", (x) => { x.settings.thirdW = !x.settings.thirdW; })}>Winnaarsronde: {set.thirdW ? "aan" : "uit"}</button>
              <button className={set.thirdL ? "on" : ""} onClick={() => doe("3e/4e plaats verliezers", (x) => { x.settings.thirdL = !x.settings.thirdL; })}>Verliezersronde: {set.thirdL ? "aan" : "uit"}</button>
            </div>
          </div>
        </div>
        <ul><KoPast naam="Winnaarsronde" info={D.bracketInfo(W)} />{set.lCount !== 0 && <KoPast naam="Verliezersronde" info={D.bracketInfo(Lq)} />}</ul>
        {aangevuld > 0 && <p className="hint" data-aanvul-info>Winnaarsronde aangevuld met {aangevuld} beste volgende {aangevuld === 1 ? "nummer" : "nummers"} (eerst wie net niet door was). Met uitslagen van de tablets rekent de app wie dat zijn (winst%, legsaldo, gemiddelde); anders kies je hieronder zelf.</p>}
        {q && q.aangevuld.length > 0 && !q.kiezen && !q.gekozenUit && <p className="hint" data-aangevuld>Aangevuld: {q.aangevuld.map((id) => { const d = q.W.find((x) => x.pid === id)!; return `${D.spelerNaam(s, id)} (nr ${d.place}, poule ${s.pools[d.pool].name})`; }).join(", ")}</p>}
        {(q?.kiezen || q?.gekozenUit) && <AanvulKeuze kiezen={(q.kiezen ?? q.gekozenUit)!} />}
        <p className="hint">Spelers uit dezelfde poule komen in tegenovergestelde helften (bij meer dan 2 per poule: verschillende kwarten). Vrijlotingen gaan bij voorkeur naar de poulewinnaars.</p>
        {open.length > 0 && <p className="warn">Nog niet alle poules zijn afgerond: {open.map((p) => "Poule " + p.name).join(", ")}</p>}
        <button className="pri big" disabled={open.length > 0 || !!q?.kiezen} onClick={() => {
          zetUi({ koTab: "W" });
          doe("Knock-out schema gemaakt", (x) => { const r = D.koGenerate(x); if (r !== true) return r; x.phase = "knockout"; }, { ok: "Knock-out schema gemaakt – wedstrijden zijn aan de borden toegewezen" });
        }}>Knock-out schema maken</button>
      </div>
    );
  }
  if (!s.ko) return null;
  const res = D.koResolve(s);
  const keys = (["W", "L"] as const).filter((k) => s.ko!.brackets[k]);
  const tab = keys.includes(ui.koTab as SchemaKey) || (ui.koTab === "B" && keys.length > 1) ? ui.koTab : keys[0];
  const toon = tab === "B" ? keys : [tab as SchemaKey];
  return (
    <>
      <div className="subtabs noprint">
        {keys.map((k) => <button key={k} className={tab === k ? "on" : ""} onClick={() => zetUi({ koTab: k })}>{D.schemaTitel(k)}</button>)}
        {keys.length > 1 && <button className={tab === "B" ? "on" : ""} onClick={() => zetUi({ koTab: "B" })}>Beide</button>}
        <div className="spacer" /><button onClick={() => ga("slips")}>Briefjes →</button>
      </div>
      {toon.map((k) => <SchemaSectie key={k} k={k} res={res} />)}
      <div className="card noprint"><h3>Schema beheren</h3>
        <div className="row">
          {keys.map((k) => <button key={"r" + k} onClick={async () => {
            const ok = await vraag(D.schemaTitel(k) + " opnieuw indelen?", <p>De spelers worden opnieuw over het schema verdeeld (met dezelfde regels). Vrijlotingen gaan naar de best geplaatsten; bij dezelfde plek naar de beste poule-uitslag (als alle poules met uitslagen gespeeld zijn).</p>, [{ label: "Annuleren", value: false }, { label: "Opnieuw indelen", value: true, cls: "pri" }]);
            if (ok) doe(D.schemaTitel(k) + " opnieuw ingedeeld", (x) => D.koRebuild(x, k));
          }}>{D.schemaTitel(k)} opnieuw indelen</button>)}
          {keys.map((k) => { const br = s.ko!.brackets[k]!; return br.size >= 4 ? (
            <button key={"t" + k} className={br.third ? "on" : ""} onClick={() => {
              const t = res.map[k + ":T"];
              if (t && t.winner) { melding("De wedstrijd om de 3e plaats is al gespeeld."); return; }
              doe("3e/4e plaats " + D.schemaTitel(k).toLowerCase(), (x) => { const b = x.ko!.brackets[k]!; b.third = !b.third; x.settings[k === "W" ? "thirdW" : "thirdL"] = b.third; if (!b.third) delete x.ko!.m[k + ":T"]; });
            }}>3e/4e plaats {D.schemaTitel(k).toLowerCase()}: {br.third ? "aan" : "uit"}</button>
          ) : null; })}
          <button className="danger" onClick={async () => {
            const ok = await vraag("Knock-out schema verwijderen?", <p>Alle knock-outuitslagen worden gewist en je gaat terug naar de poule-eindstanden. (Dit kan daarna nog ongedaan gemaakt worden.)</p>, [{ label: "Annuleren", value: false }, { label: "Verwijderen", value: true, cls: "danger" }]);
            if (ok) { zetUi({ view: "rank" }); doe("Knock-out schema verwijderd", (x) => { x.ko = null; x.phase = "poolplay"; }); }
          }}>Knock-out schema verwijderen</button>
        </div>
        <p className="hint">Opnieuw indelen kan alleen zolang er in dat schema nog geen uitslag is ingevoerd.</p>
      </div>
    </>
  );
}

export function SchemaSectie({ k, res, alleenLezen = false }: { k: SchemaKey; res: Afgeleid; alleenLezen?: boolean }) {
  const { st } = useTafel();
  const br = st.ko!.brackets[k]!, pname = naamVan(st);
  if (br.size < 2) return <div className="card"><h2>{D.schemaTitel(k)}</h2>{br.size === 1 ? <div className="champ">🏆 Enige deelnemer: <b>{pname(br.slots[0])}</b></div> : <p>Geen spelers.</p>}</div>;
  const bs = D.koBracketState(st, res, k)!, R = D.log2(br.size);
  return (
    <div className="card" data-schema={k}><h2>{D.schemaTitel(k)}</h2>
      {bs.champion && <div className="champ">🏆 Winnaar {D.schemaTitel(k).toLowerCase()}: <b>{pname(bs.champion)}</b> &nbsp; · 2e: {pname(bs.second)}{bs.third ? " · 3e: " + pname(bs.third) + " · 4e: " + pname(bs.fourth) : ""}</div>}
      {!alleenLezen && <Controle k={k} />}
      <div className="bracket">
        {D.range(R).map((r) => (
          <div key={r} className="round"><h4>{D.roundName(br.size, r)}</h4>
            <div className="rcol">{res.list.filter((d) => d.br === k && d.r === r && !d.third).map((d) => <WedstrijdVak key={d.id} d={d} alleenLezen={alleenLezen} />)}</div>
            {r === R - 1 && res.map[k + ":T"] && <><h4 style={{ marginTop: "1rem" }}>3e/4e plaats</h4><WedstrijdVak d={res.map[k + ":T"]} alleenLezen={alleenLezen} /></>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Controle({ k }: { k: SchemaKey }) {
  const { st } = useTafel();
  const br = st.ko!.brackets[k]!, rep = D.bracketReport(br), R = D.log2(br.size), pname = naamVan(st);
  const items: React.ReactNode[] = [];
  if (rep.earliest == null) items.push("✓ Geen twee spelers uit dezelfde poule in dit schema.");
  else if (rep.ok) items.push(<>✓ Spelers uit dezelfde poule treffen elkaar op zijn vroegst in: <b>{D.roundName(br.size, rep.earliest - 1)}</b>{rep.earliest < R ? " (beste mogelijke, want " + rep.maxK + " spelers per poule in dit schema)" : ""}</>);
  else rep.problems.forEach((p) => items.push(<>⚠ <b>Waarschuwing:</b> {pname(p.a)} en {pname(p.b)} (poule {st.pools[p.pool].name}) kunnen elkaar al treffen in de <b>{D.roundName(br.size, p.r - 1)}</b></>));
  const topNaam = rep.top === 1 ? "poulewinnaars" : "nummers " + rep.top;
  if (rep.r1Top === 0) items.push("✓ Geen " + topNaam + " tegen elkaar in de eerste ronde.");
  else items.push((rep.r1TopAvoidable ? "⚠ " : "• ") + rep.r1Top + "x twee " + topNaam + " tegen elkaar in de eerste ronde" + (rep.r1TopAvoidable ? "" : " (onvermijdelijk bij dit aantal)") + ".");
  if (rep.byes.length) items.push("• " + rep.byes.length + " vrijloting" + (rep.byes.length > 1 ? "en" : "") + ": " + rep.byes.map((p) => pname(p) + " (" + D.herkomst(st, p) + ")").join(", "));
  else items.push("✓ Geen vrijlotingen nodig.");
  const warn = !rep.ok || (rep.r1Top && rep.r1TopAvoidable);
  return <div className={"card check " + (warn ? "warnbox" : "")}><b>Controle indeling</b><ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>;
}

function WedstrijdVak({ d, alleenLezen }: { d: Wedstrijd; alleenLezen: boolean }) {
  const { st, zetUi } = useTafel();
  const winnaar = useWinnaar();
  const pname = naamVan(st), tag = (p: string | null) => D.herkomst(st, p);
  if (d.bye) return <div className="match st-bye"><div className="mh">Vrijloting</div><div className="pl win">{pname(d.winner)} <small>{tag(d.winner)}</small></div><div className="pl tbd">— vrij —</div></div>;
  const m = d.meta || {};
  let kop: React.ReactNode;
  if (d.status === "bord") kop = <><b style={{ color: "var(--text)" }}>Bord {m.board}</b>{m.playing ? " · bezig" : m.slip ? " · briefje ✓" : ""} · Teller: {D.tellerNaam(st, m.teller)}</>;
  else if (d.status === "gespeeld") kop = "Gespeeld" + (m.playedOn ? " op bord " + m.playedOn : "") + (m.teller ? " · Teller: " + pname(m.teller) : "");
  else if (d.status === "gereed") kop = "Wacht op een vrij bord";
  else kop = "Wacht op spelers";
  const speler = (k: number) => {
    const p = d.players[k];
    if (p == null) return <div className="pl tbd">nog onbekend</div>;
    const cls = d.winner ? (d.winner === p ? "win" : "lose") : "";
    if (alleenLezen) return <div className={"pl " + cls}><span>{pname(p)}</span><small>{tag(p)}</small></div>;
    return <button className={"pl " + cls} onClick={() => winnaar(d.id, p, false)}><span>{pname(p)}</span><small>{tag(p)}</small></button>;
  };
  return (
    <div className={"match st-" + d.status + (m.playing ? " playing" : "")} data-wedstrijd={d.id}>
      {alleenLezen ? <div className="mh"><span>{kop}</span></div> : <button className="mh" onClick={() => zetUi({ modal: { t: "match", id: d.id } })}><span>{kop}</span><span>⋯</span></button>}
      {speler(0)}{speler(1)}
    </div>
  );
}

/* ---------- BRIEFJES ---------- */
export function Briefjes() {
  const { st, doe, zetUi } = useTafel();
  const s = st, pname = naamVan(s);
  const open = (doc: string, arg: string | null = null) => zetUi({ preview: { doc, arg }, view: "print" });
  if (s.phase === "poolplay") return (
    <>
      <div className="card"><h2>Briefjes – poulefase</h2><p className="hint">Het knock-outschema is nog niet gemaakt. Hieronder de speelvolgorde per poule met tellers.</p>
        <div className="row"><button className="pri" onClick={() => open("poolSlips", "all")}>🖨 Wedstrijdbriefjes afdrukken</button><button onClick={() => open("poolSheets", "all")}>🖨 Poulebladen</button></div>
      </div>
      <Schema ingeklapt={false} />
    </>
  );
  if (!s.ko) return null;
  const res = D.koResolve(s);
  const op = s.ko.boards.filter((b) => b.matchId).map((b) => res.map[b.matchId!]);
  const wacht = res.list.filter((d) => d.status === "gereed").sort(D.koPrio);
  const wachtSpelers = res.list.filter((d) => d.status === "wacht").length;
  const gespeeld = res.list.filter((d) => d.status === "gespeeld").sort((a, b) => (b.meta.t || 0) - (a.meta.t || 0));
  const vrij = s.ko.boards.filter((b) => !b.matchId && !b.off);
  const knopBriefje = (d: Wedstrijd) => doe("Briefje " + (d.meta.slip ? "niet " : "") + "geschreven", (x) => { const m = x.ko!.m[d.id]; m.slip = !m.slip; });
  const knopBezig = (d: Wedstrijd) => doe("Wedstrijd " + (d.meta.playing ? "niet meer " : "") + "bezig", (x) => { const m = x.ko!.m[d.id]; m.playing = !m.playing; if (m.playing) m.slip = true; });
  return (
    <>
      <div className="card noprint">
        <div className="row"><h2 style={{ margin: 0 }}>Volgende wedstrijden / Briefjes</h2><div className="spacer" /><button className="pri" onClick={() => open("koSlips")}>🖨 Briefjes afdrukken</button></div>
        <p className="hint">Schrijf de briefjes over, markeer ze als geschreven en zet ze op &quot;bezig&quot; zodra er gegooid wordt. Tik op &quot;Uitslag&quot; om de winnaar in te voeren.</p>
        {vrij.length > 0 && <p>Vrije borden: {vrij.map((b) => <span key={b.n} className="pill ok" style={{ marginRight: ".3rem" }}>Bord {b.n}</span>)}</p>}
      </div>
      <h3>Op een bord ({op.length})</h3>
      {!op.length && <p className="muted">Geen wedstrijden op een bord.</p>}
      {op.map((d) => {
        const m = d.meta, conflict = m.teller && D.busySet(s, res, d.id).has(m.teller);
        return (
          <div key={d.id} className={"slip " + (m.playing ? "playing" : m.slip ? "written" : "")} data-briefje={d.id}>
            <div className="sline"><span className="sb">Bord {m.board}</span><span className="sep">|</span><span>{D.wedstrijdLabel(d)}</span><span className="sep">|</span><span><b>{pname(d.players[0])}</b> vs <b>{pname(d.players[1])}</b></span><span className="sep">|</span><span>Teller: <b>{D.tellerNaam(s, m.teller)}</b></span></div>
            <div className="why">{m.tellerWhy || ""}{conflict && <> <span className="warn">⚠ Deze teller is ook elders bezig!</span></>}</div>
            <div className="sbtns noprint">
              <button className={m.slip ? "on" : ""} onClick={() => knopBriefje(d)}>✎ Briefje geschreven{m.slip ? " ✓" : ""}</button>
              <button className={m.playing ? "on" : ""} onClick={() => knopBezig(d)}>▶ Bezig{m.playing ? " ✓" : ""}</button>
              <button onClick={() => zetUi({ modal: { t: "teller", id: d.id } })}>Teller wijzigen</button>
              <button className="pri" onClick={() => zetUi({ modal: { t: "match", id: d.id } })}>Uitslag…</button>
            </div>
          </div>
        );
      })}
      <h3 style={{ marginTop: "1.4rem" }}>Klaar om te spelen – wacht op een vrij bord ({wacht.length})</h3>
      {!wacht.length && <p className="muted">Geen.</p>}
      {wacht.map((d) => (
        <div key={d.id} className="slip queued"><div className="sline"><span className="sb">Bord ?</span><span className="sep">|</span><span>{D.wedstrijdLabel(d)}</span><span className="sep">|</span><span><b>{pname(d.players[0])}</b> vs <b>{pname(d.players[1])}</b></span><span className="sep">|</span><span className="muted">Teller: volgt bij toewijzing</span></div>
          <div className="sbtns noprint"><button onClick={() => zetUi({ modal: { t: "match", id: d.id } })}>Details…</button></div></div>
      ))}
      {wachtSpelers > 0 && <p className="muted">{wachtSpelers} wedstrijd(en) wachten nog op uitslagen van eerdere rondes.</p>}
      {gespeeld.length > 0 && (
        <details className="noprint" style={{ marginTop: "1rem" }}><summary style={{ minHeight: 48, padding: ".6rem 0" }}>Gespeelde wedstrijden ({gespeeld.length}) – corrigeren</summary>
          {gespeeld.map((d) => (
            <div key={d.id} className="slip queued"><div className="sline"><span>{D.wedstrijdLabel(d)}</span><span className="sep">|</span><span><b>{pname(d.winner)}</b> won van {pname(d.loser)}</span>{d.meta.playedOn ? <><span className="sep">|</span><span className="muted">Bord {d.meta.playedOn}</span></> : null}</div>
              <div className="sbtns"><button onClick={() => zetUi({ modal: { t: "match", id: d.id } })}>Corrigeren…</button></div></div>
          ))}
        </details>
      )}
    </>
  );
}

/* ---------- VENSTERS (wedstrijd / teller) ---------- */
export function Modals() {
  const { st, ui, zetUi } = useTafel();
  if (!ui.modal || !st.ko) return null;
  const res = D.koResolve(st), d = res.map[ui.modal.id];
  if (!d) return null;
  return (
    <div className="back" onClick={(e) => { if (e.target === e.currentTarget) zetUi({ modal: null }); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={D.wedstrijdLabel(d)}>{ui.modal.t === "teller" ? <TellerVenster d={d} res={res} /> : <WedstrijdVenster d={d} res={res} />}</div>
    </div>
  );
}
function WedstrijdVenster({ d, res }: { d: Wedstrijd; res: Afgeleid }) {
  const { st, doe, zetUi, vraag } = useTafel();
  const winnaar = useWinnaar();
  const m = d.meta || {}, pname = naamVan(st);
  const vrij = st.ko!.boards.filter((b) => !b.off && !b.matchId);
  return (
    <>
      <h3>{D.wedstrijdLabel(d)}</h3>
      {d.status === "bord" && <p><span className="pill blue">Bord {m.board}</span> {m.playing && <span className="pill busy">Bezig</span>}{m.slip && <> <span className="pill blue">Briefje geschreven</span></>}</p>}
      {d.status === "gespeeld" && <p className="muted">Gespeeld{m.playedOn ? " op bord " + m.playedOn : ""}.</p>}
      {d.status === "gereed" && <p className="warn">Wacht op een vrij bord.</p>}
      {!d.ready ? <p className="muted">Deze wedstrijd wacht nog op de uitslag van een eerdere wedstrijd.</p> : (
        <>
          <p className="hint">Tik de winnaar aan:</p>
          <div className="winbtns">
            {d.players.map((p) => <button key={p} className={"winbtn " + (d.winner === p ? "on" : "")} onClick={() => winnaar(d.id, p!, true)}>{d.winner === p ? "🏆 " : ""}{pname(p)}<small>{D.herkomst(st, p)}</small></button>)}
          </div>
          {d.winner && !D.koCanEdit(res, d) && <p className="warn">Deze uitslag is vastgezet omdat de volgende wedstrijd al gespeeld is.</p>}
        </>
      )}
      {(d.status === "bord" || (d.status === "gespeeld" && m.teller)) && (
        <div className="card" style={{ marginTop: ".6rem" }}><div className="row">
          <div>Teller: <b className="big">{D.tellerNaam(st, m.teller)}</b><div className="why">{m.tellerWhy || ""}</div></div><div className="spacer" />
          {d.status === "bord" && <button onClick={() => zetUi({ modal: { t: "teller", id: d.id } })}>Teller wijzigen</button>}
        </div></div>
      )}
      {d.status === "bord" && (
        <div className="row">
          <button className={m.slip ? "on" : ""} onClick={() => doe("Briefje " + (m.slip ? "niet " : "") + "geschreven", (x) => { const mm = x.ko!.m[d.id]; mm.slip = !mm.slip; })}>✎ Briefje geschreven{m.slip ? " ✓" : ""}</button>
          <button className={m.playing ? "on" : ""} onClick={() => doe("Wedstrijd " + (m.playing ? "niet meer " : "") + "bezig", (x) => { const mm = x.ko!.m[d.id]; mm.playing = !mm.playing; if (mm.playing) mm.slip = true; })}>▶ Bezig{m.playing ? " ✓" : ""}</button>
        </div>
      )}
      {(d.status === "bord" || d.status === "gereed") && vrij.length > 0 && (
        <><p className="hint" style={{ marginTop: ".8rem" }}>Naar ander (vrij) bord verplaatsen:</p>
          <div className="row">{vrij.map((b) => <button key={b.n} onClick={() => doe("Naar bord " + b.n, (x) => D.koMoveBoard(x, d.id, b.n))}>Bord {b.n}</button>)}</div></>
      )}
      <div className="dlg-btns">
        {d.winner && D.koCanEdit(res, d) && <button className="danger" onClick={async () => {
          const ok = await vraag("Uitslag wissen?", <p>De wedstrijd komt weer open te staan.</p>, [{ label: "Annuleren", value: false }, { label: "Wissen", value: true, cls: "danger" }]);
          if (ok) doe("Uitslag gewist", (x) => D.koClear(x, d.id));
        }}>Uitslag wissen</button>}
        <button className="pri" onClick={() => zetUi({ modal: null })}>Sluiten</button>
      </div>
    </>
  );
}
function TellerVenster({ d, res }: { d: Wedstrijd; res: Afgeleid }) {
  const { st, doe, zetUi } = useTafel();
  const m = d.meta || {}, busy = D.busySet(st, res, d.id), pending = D.pendingSet(st, res), cnt = D.tellerCounts(st), pname = naamVan(st);
  const b = st.ko!.boards.find((x) => x.n === m.board);
  const sug = b ? D.suggestTeller(st, res, d, b, busy) : null;
  const kand = st.players.filter((p) => !d.players.includes(p.id)).sort((x, y) => (Number(pending.has(x.id)) - Number(pending.has(y.id))) || (Number(busy.has(x.id)) - Number(busy.has(y.id))) || x.name.localeCompare(y.name));
  const kies = (pid: string | null) => { zetUi({ modal: { t: "match", id: d.id } }); doe(pid ? "Teller: " + pname(pid) : "Teller automatisch", (x) => D.koSetTeller(x, d.id, pid)); };
  return (
    <>
      <h3>Teller kiezen</h3>
      <p>{D.wedstrijdLabel(d)}: <b>{pname(d.players[0])}</b> vs <b>{pname(d.players[1])}</b></p>
      {sug && sug.pid && <><p>Automatisch: <b>{pname(sug.pid)}</b> <span className="why">({sug.why})</span></p><div className="row"><button className="pri" onClick={() => kies(null)}>Automatisch (regel) gebruiken</button></div></>}
      <p className="hint" style={{ marginTop: ".8rem" }}>Of kies zelf (uitgeschakelde spelers eerst):</p>
      <div className="plpick">
        {kand.map((p) => {
          const lab = [pending.has(p.id) ? "speelt nog" : "uitgeschakeld"];
          if (busy.has(p.id)) lab.push("⚠ nu bezig op een bord");
          lab.push((cnt[p.id] || 0) + "× geteld");
          return <button key={p.id} className={m.teller === p.id ? "on" : ""} onClick={() => kies(p.id)}><span>{p.name}</span><small>{lab.join(" · ")}</small></button>;
        })}
      </div>
      <div className="dlg-btns"><button onClick={() => zetUi({ modal: { t: "match", id: d.id } })}>Terug</button></div>
    </>
  );
}
