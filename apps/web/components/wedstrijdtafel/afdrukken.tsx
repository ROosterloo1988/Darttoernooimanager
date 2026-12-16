"use client";
import { useContext, useMemo, useState } from "react";
import * as D from "@dart/logica";
import { maakAfdrukken, BEST_OF, boTxt } from "@dart/logica/afdrukken";
import { TafelContext } from "./context";

type Preview = { doc: string; arg: string | null };

/** Document afdrukken: alleen #afdruk (direct onder body) gaat naar de printer, A4 staand of liggend. */
function printen(html: string, liggend: boolean) {
  let el = document.getElementById("afdruk");
  if (!el) { el = document.createElement("div"); el.id = "afdruk"; document.body.appendChild(el); }
  el.innerHTML = html;
  let stijl = document.getElementById("afdrukPagina");
  if (!stijl) { stijl = document.createElement("style"); stijl.id = "afdrukPagina"; document.head.appendChild(stijl); }
  stijl.textContent = "@page{size:A4 " + (liggend ? "landscape" : "portrait") + ";margin:9mm}";
  document.body.classList.add("printing");
  const klaar = () => { document.body.classList.remove("printing"); el!.innerHTML = ""; stijl!.textContent = ""; window.removeEventListener("afterprint", klaar); };
  window.addEventListener("afterprint", klaar);
  setTimeout(() => window.print(), 60);
}

/** Tab Afdrukken. Zonder stand (inschrijving nog open) alleen de lege formulieren. */
export function Afdrukken({ leeg = false, naam = "Darttoernooi" }: { leeg?: boolean; naam?: string }) {
  const tafel = useContext(TafelContext);
  const [eigenPreview, setEigenPreview] = useState<Preview | null>(null);
  const st = useMemo(() => (tafel && !leeg ? tafel.st : D.nieuweStand(naam)), [tafel, leeg, naam]);
  const preview = tafel && !leeg ? tafel.ui.preview : eigenPreview;
  const zetPreview = (p: Preview | null) => { if (tafel && !leeg) tafel.zetUi({ preview: p }); else setEigenPreview(p); window.scrollTo(0, 0); };
  const pr = useMemo(() => maakAfdrukken(st), [st]);
  const knop = (doc: string, label: string, arg: string | null = null, cls = "") => <button key={doc + (arg ?? "")} className={cls} onClick={() => zetPreview({ doc, arg })}>{label}</button>;

  if (preview && pr.DOCS[preview.doc]) {
    const d = pr.DOCS[preview.doc];
    const html = pr.buildDoc(preview.doc, preview.arg);
    let markeer: React.ReactNode = null;
    if (d.mark && st.ko && tafel) {
      const ids = pr.koSlipMatches(preview.doc === "koSlipsAll").filter((x) => x.meta.board && !x.meta.slip).map((x) => x.id);
      if (ids.length) markeer = <button onClick={() => tafel.doe(ids.length + " briefjes gemarkeerd als geschreven", (s) => { ids.forEach((id) => { s.ko!.m[id].slip = true; }); }, { ok: ids.length + " briefjes gemarkeerd als geschreven", metOngedaan: true })}>✎ {ids.length} briefje{ids.length > 1 ? "s" : ""} markeren als geschreven</button>;
    }
    return (
      <>
        <div className="card noprint">
          <div className="row"><button onClick={() => zetPreview(null)}>← Terug</button><h2 style={{ margin: 0 }}>{pr.docTitle(preview.doc, preview.arg)}</h2><div className="spacer" />{markeer}<button className="pri big" onClick={() => printen(html, !!d.land)}>🖨 Afdrukken</button></div>
          <p className="hint">Voorbeeld (verkleind). Kies bij het afdrukken papierformaat A4{d.land ? ", liggend" : ""} en schaal 100%.</p>
        </div>
        <div className="pr-preview" data-voorbeeld={preview.doc} dangerouslySetInnerHTML={{ __html: html }} />
      </>
    );
  }

  const s = st;
  const boKeuze = (k: "bestOfPool" | "bestOfKO" | "bestOfFinal", label: string) => (
    <div className="set"><label htmlFor={k}>{label}</label>
      <select id={k} value={s.settings[k]} disabled={!tafel || leeg} onChange={(e) => { const v = +e.target.value; tafel?.doe((k === "bestOfPool" ? "Poules" : k === "bestOfKO" ? "Knock-out" : "Finales") + ": " + boTxt(v), (x) => { x.settings[k] = v; }); }}>
        {BEST_OF.map((n) => <option key={n} value={n}>{boTxt(n)}</option>)}
      </select>
    </div>
  );
  const grootte = Math.max(s.ko?.brackets.W?.size ?? 0, s.ko?.brackets.L?.size ?? 0) || 16;
  const metDerde = s.ko ? !!(s.ko.brackets.W?.third || s.ko.brackets.L?.third) : !!(s.settings.thirdW || s.settings.thirdL);
  const rondeKeuze = ([sleutel, naam]: [string, string]) => {
    const eigen = s.settings.bestOfRonden?.[sleutel];
    return (
      <div className="set" key={sleutel}><label htmlFor={"bo-" + sleutel}>{naam}</label>
        <select id={"bo-" + sleutel} data-bo-ronde={sleutel} value={eigen ?? 0} disabled={!tafel || leeg} onChange={(e) => {
          const v = +e.target.value;
          tafel?.doe(naam + ": " + (v ? boTxt(v) : "zoals knock-out"), (x) => {
            const m = { ...(x.settings.bestOfRonden || {}) };
            if (v) m[sleutel] = v; else delete m[sleutel];
            if (Object.keys(m).length) x.settings.bestOfRonden = m; else delete x.settings.bestOfRonden;
          });
        }}>
          <option value={0}>Zoals knock-out ({boTxt(s.settings.bestOfKO)})</option>
          {BEST_OF.map((n) => <option key={n} value={n}>{boTxt(n)}</option>)}
        </select>
      </div>
    );
  };
  return (
    <>
      {!leeg && (
        <div className="card"><h2>Afdrukken</h2>
          <p className="hint">Alle briefjes en schema&apos;s worden automatisch ingevuld met namen, bordnummers en tellers. Je krijgt eerst een voorbeeld te zien.</p>
          <div className="sets">
            {boKeuze("bestOfPool", "Poulewedstrijden")}{boKeuze("bestOfKO", "Knock-outwedstrijden")}{boKeuze("bestOfFinal", "Finales")}
            <div className="set"><label>Kolommen 180 en HF (high finish)</label>
              <button className={s.settings.slipStats !== false ? "on" : ""} onClick={() => tafel?.doe("Kolommen 180/HF " + (s.settings.slipStats !== false ? "uit" : "aan"), (x) => { x.settings.slipStats = x.settings.slipStats === false; })}>{s.settings.slipStats !== false ? "Aan" : "Uit"}</button>
            </div>
          </div>
          <details className="mt-2" data-bo-rondes open={!!s.settings.bestOfRonden}>
            <summary className="cursor-pointer font-semibold">Best of per knock-outronde</summary>
            <p className="hint">Een ronde zonder eigen keuze volgt de knock-outwedstrijden. De finale volgt Finales. Geldt voor de briefjes, het schema en de tablets.</p>
            <div className="sets">{D.koRondes(grootte, metDerde).map(rondeKeuze)}</div>
          </details>
        </div>
      )}
      {!leeg && (
        <div className="card"><h3>Poulefase</h3>
          {s.pools.length ? (
            <>
              {s.phase === "pools" && <p className="warn">Let op: de poule-indeling is nog niet vastgezet.</p>}
              <div className="row">
                {knop("poolOverview", "📋 Poule-indeling (ophangen)")}
                {knop("poolSheets", "📄 Poulebladen (1 A4 per poule)", "all")}
                {knop("poolSlips", "✂ Wedstrijdbriefjes alle poules (" + s.pools.reduce((a, p) => a + D.rr(p.players.length), 0) + ")", "all", "pri")}
              </div>
              <p className="hint" style={{ marginTop: ".8rem" }}>Per poule:</p>
              <div className="row">{s.pools.flatMap((p, i) => [knop("poolSlips", "Briefjes poule " + p.name + " (" + D.rr(p.players.length) + ")", String(i)), knop("poolSheets", "Blad " + p.name, String(i))])}</div>
            </>
          ) : <p className="muted">Beschikbaar zodra er een poule-indeling is gekozen.</p>}
        </div>
      )}
      {!leeg && (
        <div className="card"><h3>Knock-out</h3>
          {s.ko && s.phase === "knockout" ? (
            <>
              <div className="row">
                {knop("koSlips", "✂ Briefjes wedstrijden op een bord (" + pr.koSlipMatches(false).length + ")", null, "pri")}
                {knop("koSlipsAll", "✂ Op een bord + wachtrij (" + pr.koSlipMatches(true).length + ")")}
                {s.ko.brackets.W && s.ko.brackets.W.size > 1 && knop("bracketW", "🏆 Schema winnaarsronde")}
                {s.ko.brackets.L && s.ko.brackets.L.size > 1 && knop("bracketL", "🏆 Schema verliezersronde")}
              </div>
              <p className="hint">Briefjes uit de wachtrij hebben nog geen bord en teller: die vul je in zodra de wedstrijd een bord krijgt.</p>
            </>
          ) : <p className="muted">Beschikbaar zodra het knock-outschema is gemaakt.</p>}
        </div>
      )}
      <div className="card"><h3>Lege formulieren – vooraf printen, met de hand invullen</h3>
        <p className="hint">Handig als er op de toernooilocatie geen printer is. Bij de poules staan de speelvolgorde en de teller per wedstrijd al vast met letters (A, B, C…): je schrijft alleen de namen op het pouleblad en op de briefjes.</p>
        <p style={{ marginBottom: ".3rem" }}><b>Poulebladen</b> (uitslagentabel + speelvolgorde met tellers)</p>
        <div className="row">{[3, 4, 5, 6, 7, 8].map((n) => knop("blankPoolSheet", n + " spelers", String(n)))}</div>
        <p style={{ margin: ".9rem 0 .3rem" }}><b>Wedstrijdbriefjes per poule</b> (alle wedstrijden met letters en teller)</p>
        <div className="row">{[3, 4, 5, 6, 7, 8].map((n) => knop("blankPoolSlips", n + " spelers (" + D.rr(n) + ")", String(n)))}</div>
        <p style={{ margin: ".9rem 0 .3rem" }}><b>Knock-outschema</b> (A4 liggend)</p>
        <div className="row">{[4, 8, 16, 32].map((n) => knop("blankBracket", n + " spelers", String(n)))}</div>
        <p style={{ margin: ".9rem 0 .3rem" }}><b>Overig</b></p>
        <div className="row">{knop("blankRegister", "📝 Inschrijflijst")}{knop("blankOverview", "📋 Poule-indeling")}{knop("blank", "✂ Lege wedstrijdbriefjes (4 per A4)")}</div>
      </div>
    </>
  );
}
