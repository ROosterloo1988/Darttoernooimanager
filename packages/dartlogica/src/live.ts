/*
 * Live meekijken (v2 fase 8). Pure functies voor de server (berichten maken), de livepagina en het publieksscherm.
 *
 * - `LiveWedstrijd`: een wedstrijd zoals live_ophalen/live_wedstrijd hem geeft (alleen geldige beurten).
 * - `liveBord`: de korte stand van een bord (rest, legs, wie gooit, laatste beurt, gemiddelden). Dit is ook het
 *   broadcastbericht: een paar honderd bytes, dus honderden kijkers kosten weinig.
 * - `bordBijwerken`: een bericht in de lijst verwerken (nieuwer vervangt ouder; bevestigd/vervallen verdwijnt).
 * - `bundel`: hooguit één bericht per interval per sleutel, en altijd het laatste (leading + trailing).
 */
import { x01Toestand, type Beurt, type LegStart, type X01Toestand } from "./x01.ts";
import type { X01Format } from "./bord.ts";

export type LiveBeurt = Omit<Beurt, "id" | "ongedaan">;
export type LiveWedstrijd = {
  id: string; bord: number | null; sleutel: string; a: string; b: string; format: X01Format;
  begint: string | null; status: string; winnaar: string | null; legs: LegStart[]; beurten: LiveBeurt[];
};

export type LiveBord = {
  id: string; bord: number | null; sleutel: string; a: string; b: string; status: string; format: X01Format;
  set: number; leg: number;
  legs: Record<string, number>;            // in de huidige set
  sets: Record<string, number>;
  rest: Record<string, number>;
  aan: string | null;                      // deelnemer die gooit
  gooier: string | null;                   // persoon die gooit (koppels)
  laatste: { deelnemer: string; persoon: string; score: number; bust: boolean; uit: boolean } | null;
  gem: Record<string, number>;
  n180: Record<string, number>;
  winnaar: string | null;
  begonnen: boolean;
  t: number;                               // tijdstip (ms) van deze stand: een ouder bericht wordt genegeerd
};

const ledenVoor = (leden: Record<string, string[]> | undefined, id: string) => (leden?.[id]?.length ? leden[id] : [id]);

/** Volledige X01-toestand van een livewedstrijd (voor het detail). */
export function liveToestand(w: LiveWedstrijd, leden?: Record<string, string[]>): X01Toestand {
  return x01Toestand({
    format: w.format, a: { id: w.a, leden: ledenVoor(leden, w.a) }, b: { id: w.b, leden: ledenVoor(leden, w.b) },
    begint: w.begint, legStarts: w.legs ?? [],
    beurten: w.beurten.map((x, i) => ({ ...x, id: "l" + i })),
  });
}

/** Korte stand van een bord uit een toestand (op de server) of uit de beurten (op de livepagina). */
export function liveBord(w: Omit<LiveWedstrijd, "beurten" | "legs"> & Partial<Pick<LiveWedstrijd, "beurten" | "legs">>, t: X01Toestand, tijd = Date.now()): LiveBord {
  const huidig = t.legs[t.legs.length - 1];
  const laatsteLeg = [...t.legs].reverse().find((l) => l.beurten.length);
  const lb = laatsteLeg?.beurten[laatsteLeg.beurten.length - 1];
  const rest: Record<string, number> = { [w.a]: w.format.start, [w.b]: w.format.start };
  if (t.aan) Object.assign(rest, t.aan.rest);
  else if (huidig) for (const id of [w.a, w.b]) {
    const eigen = huidig.beurten.filter((x) => x.deelnemer === id);
    rest[id] = eigen.length ? eigen[eigen.length - 1].restNa : w.format.start;
  }
  return {
    id: w.id, bord: w.bord, sleutel: w.sleutel, a: w.a, b: w.b, status: t.klaar ? "uitgespeeld" : w.status, format: w.format,
    set: huidig?.set ?? 1, leg: huidig?.leg ?? 1,
    legs: { ...t.legsGewonnen }, sets: { ...t.setsGewonnen }, rest,
    aan: t.aan?.deelnemer ?? null, gooier: t.aan?.persoon ?? null,
    laatste: lb ? { deelnemer: lb.deelnemer, persoon: lb.persoon, score: lb.score, bust: lb.bust, uit: lb.uit } : null,
    gem: { [w.a]: t.stats[w.a]?.gemiddelde ?? 0, [w.b]: t.stats[w.b]?.gemiddelde ?? 0 },
    n180: { [w.a]: t.stats[w.a]?.n180 ?? 0, [w.b]: t.stats[w.b]?.n180 ?? 0 },
    winnaar: t.winnaar, begonnen: !!w.begint, t: tijd,
  };
}

/** Bericht verwerken: vervangt het bord van dezelfde wedstrijd (als het nieuwer is), op bordnummer gesorteerd.
 *  Een bevestigde of vervallen wedstrijd verdwijnt; een nieuwe wedstrijd op hetzelfde bord vervangt de oude. */
export function bordBijwerken(lijst: LiveBord[], b: LiveBord): LiveBord[] {
  const oud = lijst.find((x) => x.id === b.id);
  if (oud && oud.t > b.t) return lijst;
  // een laat bericht van een wedstrijd die al vervangen is door een nieuwere op hetzelfde bord
  if (!oud && lijst.some((x) => x.bord != null && x.bord === b.bord && x.t > b.t)) return lijst;
  const weg = b.status === "bevestigd" || b.status === "geannuleerd";
  const rest = lijst.filter((x) => x.id !== b.id && !(b.bord != null && x.bord === b.bord && !weg));
  return (weg ? rest : [...rest, b]).sort((x, y) => (x.bord ?? 99) - (y.bord ?? 99));
}

/**
 * Bundelen: `stuur(sleutel, waarde)` roept `doe` meteen aan als het langer dan `ms` geleden is, en anders één
 * keer aan het eind van het interval met de laatste waarde. Tussenliggende waarden vallen weg.
 */
export function bundel<T>(ms: number, doe: (sleutel: string, waarde: T) => void) {
  const st = new Map<string, { laatst: number; timer: ReturnType<typeof setTimeout> | null; waarde: T | null }>();
  return function stuur(sleutel: string, waarde: T) {
    const nu = Date.now();
    const s = st.get(sleutel) ?? { laatst: 0, timer: null, waarde: null };
    st.set(sleutel, s);
    if (!s.timer && nu - s.laatst >= ms) { s.laatst = nu; doe(sleutel, waarde); return; }
    s.waarde = waarde;
    if (s.timer) return;
    s.timer = setTimeout(() => {
      s.timer = null; s.laatst = Date.now();
      const w = s.waarde as T; s.waarde = null;
      doe(sleutel, w);
      // opruimen als er een tijd niets meer komt
      setTimeout(() => { if (!s.timer && Date.now() - s.laatst >= ms) st.delete(sleutel); }, ms * 5);
    }, Math.max(0, ms - (nu - s.laatst)));
  };
}

/** "121" of "Bust" of "Uit 81" voor de laatste beurt. */
export function beurtTekst(l: LiveBord["laatste"]): string {
  if (!l) return "";
  if (l.bust) return "Bust";
  if (l.uit) return "Uit " + l.score;
  return String(l.score);
}
