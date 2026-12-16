/*
 * Kaart met de stand van één bord (v2 fase 8), voor de livepagina en de pagina "Live borden" op het publieksscherm.
 * De kleuren volgen het publieksscherm (--ps-*) als de kaart daar staat, en anders de app.
 */
import { beurtTekst, formatKort, type LiveBord } from "@dart/logica/live";
import { statTekst } from "@dart/logica/statistieken";
import "./live.css";

type Props = {
  b: LiveBord; naam: (id: string) => string; persoon: (id: string) => string; ronde: string;
  onKies?: () => void;
};

export function BordKaart({ b, naam, persoon, ronde, onKies }: Props) {
  const klaar = b.status === "uitgespeeld" || !!b.winnaar;
  const metSets = b.format.sets > 1;
  const status = klaar ? "Uitgespeeld" : b.status === "bezig" || b.laatste ? "Bezig" : "Klaar om te beginnen";
  const Kop = onKies ? "button" : "div";
  const regel = (id: string) => {
    const aan = !klaar && b.aan === id;
    const gooier = aan && b.gooier && b.gooier !== id ? persoon(b.gooier) : null;
    return (
      <div className={"lb-sp" + (aan ? " aan" : "") + (b.winnaar === id ? " win" : b.winnaar ? " verlies" : "")} data-lb-speler={naam(id)} data-aan={aan ? "1" : "0"}>
        <span className="lb-pijl" aria-hidden>{aan ? "▶" : ""}</span>
        <span className="lb-naam">
          {b.winnaar === id ? "✓ " : ""}{naam(id)}
          {gooier && <small className="lb-gooier">gooit: {gooier}</small>}
        </span>
        {metSets && <span className="lb-getal lb-sets" title="Sets">{b.sets[id] ?? 0}</span>}
        <span className="lb-getal lb-legs" title="Legs" data-lb-legs>{b.legs[id] ?? 0}</span>
        <span className="lb-rest" data-lb-rest>{klaar ? "" : b.rest[id]}</span>
      </div>
    );
  };
  return (
    <Kop type={onKies ? "button" : undefined} onClick={onKies} className={"lb" + (klaar ? " klaar" : "") + (onKies ? " kiesbaar" : "")}
      data-livebord={b.bord ?? ""} data-wedstrijd={b.id} data-status={klaar ? "uitgespeeld" : b.status}>
      <div className="lb-kop">
        <b>Bord {b.bord}</b>
        {ronde && <span className="lb-ronde">{ronde}</span>}
        <span className={"lb-status" + (klaar ? " klaar" : b.laatste ? " bezig" : "")}>{status}</span>
      </div>
      <div className="lb-kolommen" aria-hidden>
        <span />{metSets && <span>S</span>}<span>L</span><span>Rest</span>
      </div>
      {regel(b.a)}
      {regel(b.b)}
      <div className="lb-voet">
        {b.laatste ? (
          <span data-lb-laatste>
            Laatste: {persoon(b.laatste.persoon)} <b className={b.laatste.bust ? "bust" : b.laatste.score >= 100 ? "hoog" : ""}>{beurtTekst(b.laatste)}</b>
          </span>
        ) : <span>{formatKort(b.format)}</span>}
        <span className="lb-gem" title="Gemiddelde per 3 darts">
          Gem. {statTekst(b.gem[b.a] || null, "gem")} | {statTekst(b.gem[b.b] || null, "gem")}
          {(b.n180[b.a] || b.n180[b.b]) ? <> · 180: {b.n180[b.a] ?? 0} | {b.n180[b.b] ?? 0}</> : null}
        </span>
      </div>
    </Kop>
  );
}
