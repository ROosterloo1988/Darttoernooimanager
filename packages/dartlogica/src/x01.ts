/*
 * X01 scoren: een pure reducer van beurten naar de toestand van een wedstrijd.
 *
 * Invoer per beurt is de score van die beurt (geen invoer per dart). Alles wordt herberekend uit de lijst
 * beurten: rest per deelnemer, bust, uitgooien, legs, sets, wie begint en wie er gooit. Ongedaan maken en
 * corrigeren veranderen alleen de lijst; zo loopt er nooit een losse "stand" uit de pas, ook niet over legs heen.
 *
 * Werpvolgorde bij koppels: A1, B1, A2, B2 (A = het koppel dat de leg begint). Per leg en per koppel wordt
 * gekozen wie begint (`startspelers`). Bij enkel is de deelnemer zelf de speler.
 */
import type { X01Format } from "./bord.ts";

export type X01Partij = { id: string; leden: string[] };   // enkel: leden = [id]; koppels: [persoonA, persoonB]

export type Beurt = {
  id: string;                                 // door de tablet gemaakt (uuid): opnieuw versturen is veilig
  set: number;                                // 1, 2, ...
  leg: number;                                // leg binnen de set: 1, 2, ...
  nr: number;                                 // volgnummer binnen de leg: 0, 1, 2, ...
  deelnemer: string;
  persoon: string;                            // wie gooide
  score: number;                              // gescoord in deze beurt (bij bust: wat er gegooid is, telt als 0)
  darts?: number;                             // 1-3; minder dan 3 alleen bij uitgooien
  dubbel?: number | null;                     // darts op dubbel in deze beurt (alleen gevraagd als uitgooien kon)
  ongedaan?: boolean;
};

export type LegStart = { set: number; leg: number; startspelers: Record<string, string> };   // koppels: deelnemer → persoon

export type X01Invoer = {
  format: X01Format;
  a: X01Partij;
  b: X01Partij;
  begint: string | null;                      // wie de eerste leg begint (bull-up of keuze); daarna wisselend
  legStarts: LegStart[];
  beurten: Beurt[];
};

export type BeurtUitkomst = Beurt & { restVoor: number; restNa: number; bust: boolean; uit: boolean; dartsTeller: number };

export type LegToestand = {
  set: number; leg: number; begint: string; startspelers: Record<string, string> | null;
  beurten: BeurtUitkomst[]; winnaar: string | null; darts: Record<string, number>;
};

export type Statistiek = { punten: number; darts: number; gemiddelde: number; hoogsteFinish: number | null; n180: number; n140: number; n100: number; dartsOpDubbel: number; checkouts: number };

export type Aan = {
  set: number; leg: number; nr: number;
  deelnemer: string;
  persoon: string | null;                     // null = bij koppels nog niet gekozen wie begint
  rest: Record<string, number>;
  uitMogelijk: boolean;                       // kan de speler aan beurt nu uitgooien?
  advies: string | null;                      // checkout-suggestie (vanaf 170)
};

export type X01Toestand = {
  legs: LegToestand[];
  legsGewonnen: Record<string, number>;       // in de huidige set (zonder sets: in de wedstrijd)
  setsGewonnen: Record<string, number>;
  legsTotaal: Record<string, number>;
  klaar: boolean;
  winnaar: string | null;
  nodig: "begint" | "startspelers" | null;    // wat de tablet nog moet vragen voor er gegooid kan worden
  aan: Aan | null;                            // wie er nu gooit (null als klaar of als er iets nodig is)
  stats: Record<string, Statistiek>;          // per deelnemer én per persoon
  fouten: string[];                           // inconsistenties in de lijst (bijv. na een foute correctie)
};

/* ---------------- dartbord: welke scores en finishes kunnen ---------------- */

type Segment = { naam: string; punten: number; dubbel: boolean; triple: boolean };
const SEGMENTEN: Segment[] = (() => {
  const s: Segment[] = [];
  for (let n = 20; n >= 1; n--) s.push({ naam: "T" + n, punten: 3 * n, dubbel: false, triple: true });
  for (let n = 20; n >= 1; n--) s.push({ naam: "D" + n, punten: 2 * n, dubbel: true, triple: false });
  s.push({ naam: "Bull", punten: 50, dubbel: true, triple: false });
  for (let n = 20; n >= 1; n--) s.push({ naam: String(n), punten: n, dubbel: false, triple: false });
  s.push({ naam: "25", punten: 25, dubbel: false, triple: false });
  return s;
})();

/** Scores die met drie darts niet kunnen (163, 166, 169, 172, 173, 175, 176, 178, 179) en alles boven 180. */
export const MOGELIJKE_SCORES: Set<number> = (() => {
  const p = [0, ...new Set(SEGMENTEN.map((s) => s.punten))];
  const m = new Set<number>();
  for (const x of p) for (const y of p) for (const z of p) m.add(x + y + z);
  return m;
})();
export const isMogelijkeScore = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= 180 && MOGELIJKE_SCORES.has(n);

type Uit = X01Format["uit"];
const magLaatste = (s: Segment, uit: Uit) => uit === "single" || s.dubbel || (uit === "master" && s.triple);
// voorkeur voor de laatste dart: de bekende dubbels eerst
const DUBBEL_VOORKEUR = ["D20", "D16", "D8", "D18", "D12", "D10", "D4", "D14", "D2", "D6", "D9", "D19", "D17", "D15", "D13", "D11", "D7", "D5", "D3", "D1", "Bull"];
const voorkeurLaatste = (s: Segment): number => {
  const i = DUBBEL_VOORKEUR.indexOf(s.naam);
  return i >= 0 ? i : 30 + SEGMENTEN.indexOf(s);
};
// voorkeur voor de opzet-darts: T20, T19, ... dan enkels
const voorkeurOpzet = (s: Segment): number => (s.triple ? 0 : s.dubbel ? 200 : 100) + (s.naam === "25" ? 21 : 20 - (parseInt(s.naam.replace(/\D/g, ""), 10) || 0)) + (s.naam === "Bull" ? 50 : 0);

type Finish = { darts: number; route: string[] };
const FINISHES: Record<Uit, Map<number, Finish>> = (() => {
  const uitkomst = {} as Record<Uit, Map<number, Finish>>;
  for (const uit of ["double", "master", "single"] as Uit[]) {
    const beste = new Map<number, { darts: number; kost: number; route: string[] }>();
    const zet = (rest: number, darts: number, kost: number, route: string[]) => {
      const b = beste.get(rest);
      if (!b || darts < b.darts || (darts === b.darts && kost < b.kost)) beste.set(rest, { darts, kost, route });
    };
    const laatste = SEGMENTEN.filter((s) => magLaatste(s, uit));
    for (const l of laatste) {
      zet(l.punten, 1, voorkeurLaatste(l), [l.naam]);
      for (const a of SEGMENTEN) {
        zet(a.punten + l.punten, 2, voorkeurOpzet(a) + voorkeurLaatste(l), [a.naam, l.naam]);
        for (const b of SEGMENTEN) zet(a.punten + b.punten + l.punten, 3, voorkeurOpzet(a) + voorkeurOpzet(b) + voorkeurLaatste(l), [a.naam, b.naam, l.naam]);
      }
    }
    uitkomst[uit] = new Map([...beste].map(([r, v]) => [r, { darts: v.darts, route: v.route }]));
  }
  return uitkomst;
})();

/** Minimaal aantal darts om `rest` uit te gooien, of null als dat met drie darts niet kan. */
export function minDarts(rest: number, uit: Uit): number | null {
  return FINISHES[uit].get(rest)?.darts ?? null;
}
/** Kan `rest` in één beurt uitgegooid worden (bijv. niet 169, 168, 166, 165, 163, 162, 159 bij double out)? */
export const kanUit = (rest: number, uit: Uit): boolean => minDarts(rest, uit) != null;

/** Checkout-suggestie, bijv. "T20 T20 Bull" voor 170. Alleen als uitgooien in deze beurt kan. */
export function checkoutAdvies(rest: number, uit: Uit): string | null {
  const f = FINISHES[uit].get(rest);
  return f ? f.route.join(" ") : null;
}

/** Wat een score doet bij deze rest: ongeldig (foutmelding), bust, uit of gewoon. */
export function beoordeel(rest: number, score: number, format: X01Format): { fout: string | null; bust: boolean; uit: boolean } {
  if (!Number.isInteger(score) || score < 0) return { fout: "Vul een score in.", bust: false, uit: false };
  if (score > 180) return { fout: "Een beurt is hoogstens 180.", bust: false, uit: false };
  if (!MOGELIJKE_SCORES.has(score)) return { fout: `${score} kan niet met drie darts.`, bust: false, uit: false };
  const na = rest - score;
  if (na === 0) {
    if (!kanUit(rest, format.uit)) {
      return { fout: `${rest} kan niet in één beurt uitgegooid worden${format.uit === "double" ? " (double out)" : ""}.`, bust: false, uit: false };
    }
    return { fout: null, bust: false, uit: true };
  }
  if (na < 0 || (na === 1 && format.uit !== "single")) return { fout: null, bust: true, uit: false };
  return { fout: null, bust: false, uit: false };
}

/** Moet de tablet bij deze beurt vragen hoeveel darts op de dubbel gingen? (alleen als uitgooien kon) */
export const vraagDubbel = (rest: number, format: X01Format): boolean => format.uit !== "single" && kanUit(rest, format.uit);

export const legsNodig = (f: X01Format): number => Math.floor(Math.max(1, f.legs) / 2) + 1;
export const setsNodig = (f: X01Format): number => Math.floor(Math.max(1, f.sets) / 2) + 1;

const legeStat = (): Statistiek => ({ punten: 0, darts: 0, gemiddelde: 0, hoogsteFinish: null, n180: 0, n140: 0, n100: 0, dartsOpDubbel: 0, checkouts: 0 });

/* ---------------- de reducer ---------------- */

export function x01Toestand(inv: X01Invoer): X01Toestand {
  const { format: f, a, b } = inv;
  const partij = (id: string) => (id === a.id ? a : b);
  const ander = (id: string) => (id === a.id ? b.id : a.id);
  const isKoppel = a.leden.length === 2 || b.leden.length === 2;
  const fouten: string[] = [];
  const legsGewonnen: Record<string, number> = { [a.id]: 0, [b.id]: 0 };
  const setsGewonnen: Record<string, number> = { [a.id]: 0, [b.id]: 0 };
  const legsTotaal: Record<string, number> = { [a.id]: 0, [b.id]: 0 };
  const stats: Record<string, Statistiek> = {};
  const stat = (k: string) => (stats[k] ??= legeStat());
  for (const p of [a, b]) { stat(p.id); for (const l of p.leden) stat(l); }

  const leeg = (nodig: X01Toestand["nodig"]): X01Toestand => ({
    legs: [], legsGewonnen, setsGewonnen, legsTotaal, klaar: false, winnaar: null, nodig, aan: null, stats, fouten,
  });
  if (!inv.begint || (inv.begint !== a.id && inv.begint !== b.id)) {
    if (inv.beurten.some((x) => !x.ongedaan)) fouten.push("Er zijn beurten, maar niet bekend is wie begon.");
    return leeg("begint");
  }

  // actieve beurten per leg, in volgorde
  const actief = inv.beurten.filter((x) => !x.ongedaan);
  const sleutel = (s: number, l: number) => s + ":" + l;
  const perLeg = new Map<string, Beurt[]>();
  for (const x of actief) {
    const k = sleutel(x.set, x.leg);
    if (!perLeg.has(k)) perLeg.set(k, []);
    perLeg.get(k)!.push(x);
  }
  for (const lijst of perLeg.values()) lijst.sort((x, y) => x.nr - y.nr);
  // alleen een geldige keuze telt: bij beide koppels een eigen speler (een lege of half ingevulde keuze = nog kiezen)
  const startVan = (s: number, l: number) => {
    const sp = inv.legStarts.find((x) => x.set === s && x.leg === l)?.startspelers;
    return sp && [a, b].every((p) => p.leden.length !== 2 || p.leden.includes(sp[p.id])) ? sp : null;
  };

  const legs: LegToestand[] = [];
  let set = 1, leg = 1, legIndex = 0, klaar = false, winnaar: string | null = null;
  let aan: Aan | null = null, nodig: X01Toestand["nodig"] = null;
  const gehad = new Set<string>();

  for (;;) {
    const k = sleutel(set, leg);
    const begint = legIndex % 2 === 0 ? inv.begint : ander(inv.begint);
    const startspelers = isKoppel ? startVan(set, leg) : null;
    const lijst = perLeg.get(k) ?? [];
    gehad.add(k);
    const rest: Record<string, number> = { [a.id]: f.start, [b.id]: f.start };
    const lt: LegToestand = { set, leg, begint, startspelers, beurten: [], winnaar: null, darts: { [a.id]: 0, [b.id]: 0 } };
    const beurtTeller: Record<string, number> = { [a.id]: 0, [b.id]: 0 };
    const gooier = (deelnemer: string): string | null => {
      const p = partij(deelnemer);
      if (p.leden.length !== 2) return p.leden[0] ?? p.id;
      const eerste = startspelers?.[deelnemer];
      if (!eerste || !p.leden.includes(eerste)) return null;
      const tweede = p.leden.find((x) => x !== eerste) as string;
      return beurtTeller[deelnemer] % 2 === 0 ? eerste : tweede;
    };
    let volgende = begint;
    for (let i = 0; i < lijst.length; i++) {
      const x = lijst[i];
      if (x.nr !== i) { fouten.push(`Leg ${leg}${f.sets > 1 ? ` (set ${set})` : ""}: beurt ${i + 1} ontbreekt.`); break; }
      if (lt.winnaar) { fouten.push(`Leg ${leg}: er staan beurten na het uitgooien.`); break; }
      if (x.deelnemer !== volgende) { fouten.push(`Leg ${leg}, beurt ${i + 1}: verkeerde speler aan de beurt.`); break; }
      const verwacht = gooier(x.deelnemer);
      if (isKoppel && verwacht == null) { fouten.push(`Leg ${leg}: niet bekend wie er begint bij de koppels.`); break; }
      if (verwacht != null && x.persoon !== verwacht) { fouten.push(`Leg ${leg}, beurt ${i + 1}: verkeerde speler van het koppel.`); break; }
      const restVoor = rest[x.deelnemer];
      const o = beoordeel(restVoor, x.score, f);
      if (o.fout) { fouten.push(`Leg ${leg}, beurt ${i + 1}: ${o.fout}`); break; }
      let darts = 3;
      if (o.uit) {
        const min = minDarts(restVoor, f.uit) ?? 3;
        darts = x.darts ?? 3;
        if (darts < min || darts > 3) { fouten.push(`Leg ${leg}: ${restVoor} uitgooien kan niet met ${darts} ${darts === 1 ? "dart" : "darts"}.`); break; }
      }
      const restNa = o.bust ? restVoor : restVoor - x.score;
      rest[x.deelnemer] = restNa;
      beurtTeller[x.deelnemer]++;
      lt.darts[x.deelnemer] += darts;
      lt.beurten.push({ ...x, restVoor, restNa, bust: o.bust, uit: o.uit, dartsTeller: darts });
      // statistiek per deelnemer en per persoon
      const telt = o.bust ? 0 : x.score;
      for (const s of new Set([stat(x.deelnemer), stat(x.persoon)])) {   // bij enkel is dat één en dezelfde
        s.punten += telt; s.darts += darts;
        if (telt === 180) s.n180++; else if (telt >= 140) s.n140++; else if (telt >= 100) s.n100++;
        if (vraagDubbel(restVoor, f)) s.dartsOpDubbel += o.uit ? Math.max(1, x.dubbel ?? 1) : (x.dubbel ?? 0);
        if (o.uit) { s.checkouts++; s.hoogsteFinish = Math.max(s.hoogsteFinish ?? 0, restVoor); }
      }
      if (o.uit) lt.winnaar = x.deelnemer;
      volgende = ander(x.deelnemer);
    }
    legs.push(lt);
    if (fouten.length) break;

    if (!lt.winnaar) {
      // dit is de leg die nu gespeeld wordt
      if (isKoppel && !startspelers) { nodig = "startspelers"; }
      else {
        const p = gooier(volgende);
        const r = rest[volgende];
        aan = {
          set, leg, nr: lt.beurten.length, deelnemer: volgende, persoon: p, rest: { ...rest },
          uitMogelijk: kanUit(r, f.uit), advies: r <= 170 || f.uit !== "double" ? checkoutAdvies(r, f.uit) : null,
        };
      }
      break;
    }
    // leg gewonnen
    legsGewonnen[lt.winnaar]++; legsTotaal[lt.winnaar]++; legIndex++;
    if (legsGewonnen[lt.winnaar] >= legsNodig(f)) {
      if (f.sets > 1) {
        setsGewonnen[lt.winnaar]++;
        if (setsGewonnen[lt.winnaar] >= setsNodig(f)) { klaar = true; winnaar = lt.winnaar; break; }
        set++; leg = 1; legsGewonnen[a.id] = 0; legsGewonnen[b.id] = 0;
        continue;
      }
      klaar = true; winnaar = lt.winnaar; break;
    }
    leg++;
  }
  for (const k of perLeg.keys()) if (!gehad.has(k)) fouten.push(`Er staan beurten in een leg die niet gespeeld wordt (${k.replace(":", ", leg ")}).`);
  for (const s of Object.values(stats)) s.gemiddelde = s.darts ? Math.round((s.punten / s.darts) * 300) / 100 : 0;
  return { legs, legsGewonnen, setsGewonnen, legsTotaal, klaar, winnaar, nodig, aan, stats, fouten };
}

/** De volgende beurt (zonder id) voor de speler aan de beurt. */
export function nieuweBeurt(t: X01Toestand, score: number, extra: { darts?: number; dubbel?: number | null } = {}): Omit<Beurt, "id"> | null {
  if (!t.aan || t.aan.persoon == null) return null;
  return { set: t.aan.set, leg: t.aan.leg, nr: t.aan.nr, deelnemer: t.aan.deelnemer, persoon: t.aan.persoon, score, darts: extra.darts, dubbel: extra.dubbel ?? null };
}

/** Laatste (actieve) beurt ongedaan maken: blijft bewaard met `ongedaan`, zodat de server het ook weet. */
export function laatsteOngedaan(beurten: Beurt[]): Beurt[] {
  const actief = beurten.filter((x) => !x.ongedaan);
  if (!actief.length) return beurten;
  const laatste = actief.reduce((m, x) => (x.set > m.set || (x.set === m.set && (x.leg > m.leg || (x.leg === m.leg && x.nr > m.nr))) ? x : m));
  return beurten.map((x) => (x.id === laatste.id ? { ...x, ongedaan: true } : x));
}

/** Een beurt achteraf corrigeren. Geeft de nieuwe lijst, of een foutmelding als het niet past. */
export function corrigeer(inv: X01Invoer, id: string, score: number, extra: { darts?: number; dubbel?: number | null } = {}): Beurt[] | string {
  const oud = inv.beurten.find((x) => x.id === id && !x.ongedaan);
  if (!oud) return "Deze beurt bestaat niet (meer).";
  const nieuw = inv.beurten.map((x) => (x.id === id ? { ...x, score, darts: extra.darts ?? x.darts, dubbel: extra.dubbel !== undefined ? extra.dubbel : x.dubbel } : x));
  const t = x01Toestand({ ...inv, beurten: nieuw });
  if (t.fouten.length) return "Deze correctie past niet: " + t.fouten[0];
  return nieuw;
}
