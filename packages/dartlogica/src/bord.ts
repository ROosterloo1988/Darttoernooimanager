/*
 * Bordtablet: wat een tablet op zijn bord toont. Puur rekenwerk op de stand, zodat de server (route handler
 * /api/bord), de tablet en de tests precies hetzelfde zien.
 *
 * De wedstrijd op een bord komt uit de bestaande knock-outlogica (`koRefresh` vult de borden, met de
 * teller-regel). Er is dus geen aparte "pushlogica": de server zet de wedstrijd die de stand op het bord
 * zet klaar voor de tablet (tabel `wedstrijden`) en stuurt een seintje.
 */
import { koKlaar, koResolve, poolSchedule, wedstrijdLabel, type Stand, type Wedstrijd } from "./index.ts";
import { ledenVan } from "./deelnemers.ts";

/** Speelformat van één wedstrijd (X01). Vastgelegd bij het klaarzetten. */
export type X01Format = {
  start: number;                              // 301, 501, 701, ...
  in: "single" | "double";
  uit: "double" | "single" | "master";
  legs: number;                               // best of
  sets: number;                               // best of; 1 = geen sets
};

export type BordDeelnemer = { id: string; naam: string; leden: string[] };

export type BordWedstrijd = {
  sleutel: string;                            // id in de stand, bijv. "W:1:0"
  ronde: string;                              // "Winnaarsronde – Halve finale"
  finale: boolean;
  a: BordDeelnemer;
  b: BordDeelnemer;
  teller: BordDeelnemer | null;
  tellerWaarom: string;
  format: X01Format;
};

export type PouleRegel = { nr: number; a: string; b: string; teller: string | null };

export type BordWeergave =
  | { soort: "geen-bord" }                    // tablet hangt (nog) niet aan een bestaand bord
  | { soort: "voor-start" }                   // inschrijven/inchecken
  | { soort: "indeling" }                     // poule-indeling wordt gemaakt
  | { soort: "poules"; poules: { naam: string; klaar: boolean; schema: PouleRegel[] }[] }
  | { soort: "wedstrijd"; wedstrijd: BordWedstrijd }
  | { soort: "wachten"; nogTeSpelen: number }
  | { soort: "bord-uit" }                     // bord staat uit aan de wedstrijdtafel
  | { soort: "klaar" };                       // knock-out is uitgespeeld

const deelnemer = (st: Stand, id: string): BordDeelnemer => {
  const p = st.players.find((x) => x.id === id);
  return { id, naam: p ? p.name : "?", leden: ledenVan(st, id) };
};

/** Is dit de finale (van de winnaars- of verliezersronde)? Dan geldt "best of" van de finale. */
export const isFinale = (d: Wedstrijd): boolean => !d.third && d.r === d.R - 1;

/** Instellingen per fase (toernooien.formats): startscore, in, uit en sets. "Best of" (legs) blijft in de stand
 *  (`settings.bestOfPool/KO/Final`), zodat de wedstrijdtafel en de briefjes van 0.99 hetzelfde getal gebruiken. */
export type FaseFormat = { start?: number; in?: X01Format["in"]; uit?: X01Format["uit"]; sets?: number };
export type Formats = { poule?: FaseFormat; ko?: FaseFormat; finale?: FaseFormat };
export type FormatFase = keyof Formats;

/** Format van een wedstrijd: knock-out of finale (`d`), of poule (`d` null). */
export function formatVoor(st: Stand, startscore: number, d: Wedstrijd | null, formats?: Formats | null): X01Format {
  const fase: FormatFase = d == null ? "poule" : isFinale(d) ? "finale" : "ko";
  const legs = fase === "poule" ? st.settings.bestOfPool : fase === "finale" ? st.settings.bestOfFinal : st.settings.bestOfKO;
  const f = formats?.[fase] ?? {};
  const start = [101, 170, 301, 501, 701, 901, 1001].includes(Number(f.start)) ? Number(f.start) : startscore;
  return {
    start,
    in: f.in === "double" ? "double" : "single",
    uit: f.uit === "master" || f.uit === "single" ? f.uit : "double",
    legs: Math.max(1, legs | 0),
    sets: Math.max(1, Math.min(13, Number(f.sets) | 0 || 1)),
  };
}

export function formatTekst(f: X01Format): string {
  const delen = [String(f.start)];
  if (f.in === "double") delen.push("double in");
  delen.push(f.uit === "master" ? "master out" : f.uit === "single" ? "single out" : "double out");
  delen.push(f.sets > 1 ? `best of ${f.sets} sets (per set best of ${f.legs} legs)` : `best of ${f.legs} legs`);
  return delen.join(" · ");
}

/** Wat bord `n` nu moet tonen. `stand` null = het toernooi is nog niet gestart. */
export function bordWeergave(st: Stand | null | undefined, n: number | null, startscore = 501, formats?: Formats | null): BordWeergave {
  if (!st || !Array.isArray(st.players) || st.phase === "register") return { soort: "voor-start" };
  if (n == null || n < 1 || n > st.settings.boards) return { soort: "geen-bord" };
  if (st.phase === "pools") return { soort: "indeling" };
  if (st.phase === "poolplay") {
    const poules = st.pools
      .filter((p) => p.board === n)
      .map((p) => ({
        naam: p.name,
        klaar: p.players.length > 0 && p.ranking.length === p.players.length,
        schema: poolSchedule(p.players).map((g, i) => ({
          nr: i + 1,
          a: deelnemer(st, g.a).naam,
          b: deelnemer(st, g.b).naam,
          teller: g.t == null ? null : deelnemer(st, g.t).naam,
        })),
      }));
    return { soort: "poules", poules };
  }
  // knock-out
  const ko = st.ko;
  if (!ko) return { soort: "indeling" };
  const b = ko.boards.find((x) => x.n === n);
  if (!b) return { soort: "geen-bord" };
  if (b.off) return { soort: "bord-uit" };
  const res = koResolve(st);
  const d = b.matchId ? res.map[b.matchId] : undefined;
  if (d && d.ready && !d.winner && d.players[0] != null && d.players[1] != null) {
    const m = d.meta || {};
    return {
      soort: "wedstrijd",
      wedstrijd: {
        sleutel: d.id,
        ronde: wedstrijdLabel(d),
        finale: isFinale(d),
        a: deelnemer(st, d.players[0]),
        b: deelnemer(st, d.players[1]),
        teller: m.teller ? deelnemer(st, m.teller) : null,
        tellerWaarom: m.tellerWhy ?? "",
        format: formatVoor(st, startscore, d, formats),
      },
    };
  }
  if (koKlaar(st)) return { soort: "klaar" };
  return { soort: "wachten", nogTeSpelen: res.list.filter((x) => !x.bye && !x.winner).length };
}
