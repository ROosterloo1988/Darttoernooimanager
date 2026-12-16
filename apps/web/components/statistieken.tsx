/*
 * Statistieken tonen (v2 fase 7): een tabel met totalen en ranglijsten. Alleen weergave; de getallen komen uit
 * @dart/logica/statistieken. Ontbreekt een waarde (geen dubbelkans, geen gewonnen leg), dan staat er "–", nooit 0.
 */
import Link from "next/link";
import { RANGLIJST_LABEL, statTekst, type Ranglijst, type RanglijstRegel, type StatTotaal } from "@dart/logica/statistieken";

export type StatRij = { id: string; naam: string; href?: string; sub?: string; totaal: StatTotaal };

export function StatTabel({ rijen, kortsteLeg = true, wedstrijden = true, label = "Speler" }: {
  rijen: StatRij[]; kortsteLeg?: boolean; wedstrijden?: boolean; label?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm" data-stattabel>
        <thead className="text-gedempt">
          <tr className="border-b border-rand">
            <th className="px-3 py-2">{label}</th>
            {wedstrijden && <th className="px-2 py-2 text-right" title="Wedstrijden">W</th>}
            <th className="px-2 py-2 text-right">Gem.</th>
            <th className="px-2 py-2 text-right">First 9</th>
            <th className="px-2 py-2 text-right">180</th>
            <th className="px-2 py-2 text-right">140+</th>
            <th className="px-2 py-2 text-right">100+</th>
            <th className="px-2 py-2 text-right" title="Hoogste finish">Hoogste uit</th>
            <th className="px-2 py-2 text-right" title="Uitgegooid / darts op dubbel">Checkout</th>
            {kortsteLeg && <th className="px-3 py-2 text-right" title="Minste darts in een gewonnen leg">Kortste leg</th>}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rijen.map((r) => (
            <tr key={r.id} className="border-b border-rand last:border-0" data-statrij={r.naam}>
              <td className="px-3 py-2 font-semibold">
                {r.href ? <Link className="hover:underline" href={r.href}>{r.naam}</Link> : r.naam}
                {r.sub && <span className="block text-xs font-normal text-gedempt">{r.sub}</span>}
              </td>
              {wedstrijden && <td className="px-2 text-right">{r.totaal.wedstrijden}</td>}
              <td className="px-2 text-right font-semibold" data-gem>{statTekst(r.totaal.gemiddelde, "gem")}</td>
              <td className="px-2 text-right">{statTekst(r.totaal.first9, "gem")}</td>
              <td className="px-2 text-right" data-n180>{r.totaal.n180}</td>
              <td className="px-2 text-right">{r.totaal.n140}</td>
              <td className="px-2 text-right">{r.totaal.n100}</td>
              <td className="px-2 text-right" data-hf>{statTekst(r.totaal.hoogsteFinish)}</td>
              <td className="px-2 text-right" data-co>
                {statTekst(r.totaal.checkoutPct, "pct")}
                {r.totaal.dartsOpDubbel > 0 && <span className="block text-xs text-gedempt">{r.totaal.checkouts}/{r.totaal.dartsOpDubbel}</span>}
              </td>
              {kortsteLeg && <td className="px-3 text-right" data-kl>{statTekst(r.totaal.kortsteLeg)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const WAARDE: Record<Ranglijst, (t: StatTotaal) => string> = {
  gemiddelde: (t) => statTekst(t.gemiddelde, "gem"),
  first9: (t) => statTekst(t.first9, "gem"),
  n180: (t) => `${t.n180}×`,
  hoogsteFinish: (t) => statTekst(t.hoogsteFinish),
  checkoutPct: (t) => `${statTekst(t.checkoutPct, "pct")} (${t.checkouts}/${t.dartsOpDubbel})`,
  kortsteLeg: (t) => `${t.kortsteLeg} darts`,
};

/** Kaart met de top van één ranglijst. */
export function RanglijstKaart({ op, lijst, naam, href, aantal = 5 }: {
  op: Ranglijst; lijst: RanglijstRegel[]; naam: (id: string) => string; href?: (id: string) => string; aantal?: number;
}) {
  return (
    <section className="kaart" data-ranglijst={op}>
      <h3 className="mb-2 font-bold">{RANGLIJST_LABEL[op]}</h3>
      {lijst.length === 0 ? <p className="text-sm text-gedempt">Nog niets.</p> : (
        <ol className="space-y-1">
          {lijst.slice(0, aantal).map((x, i) => (
            <li key={x.id} className="flex items-baseline gap-2" data-plek={i + 1}>
              <span className="w-5 text-right text-sm text-gedempt">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{href ? <Link className="hover:underline" href={href(x.id)}>{naam(x.id)}</Link> : naam(x.id)}</span>
              <b className="tabular-nums">{WAARDE[op](x.totaal)}</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export const GEEN_STATISTIEKEN = "geen statistieken (handmatig gespeeld)";
