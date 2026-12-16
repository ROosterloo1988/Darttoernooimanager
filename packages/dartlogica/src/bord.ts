/*
 * Bordtablet: wat een tablet op zijn bord toont. Puur rekenwerk op de stand, zodat de server (route handler
 * /api/bord), de tablet en de tests precies hetzelfde zien.
 *
 * De wedstrijd op een bord komt uit de bestaande knock-outlogica (`koRefresh` vult de borden, met de
 * teller-regel). Er is dus geen aparte "pushlogica": de server zet de wedstrijd die de stand op het bord
 * zet klaar voor de tablet (tabel `wedstrijden`) en stuurt een seintje.
 */
import { bestOfVoor, koKlaar, koRefresh, koResolve, poolSchedule, wedstrijdLabel, type Stand, type Wedstrijd } from "./index.ts";
import { ledenVan } from "./deelnemers.ts";
import { pouleStand, pouleWedstrijden, tiebreakersVan, uitslagTekst } from "./poulestand.ts";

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

export type PouleStandRegel = { plek: number; naam: string; gewonnen: number; verloren: number; saldo: number };
export type PouleRegel = { nr: number; sleutel: string; a: string; b: string; teller: string | null; uitslag: string | null; winnaar: string | null };

export type BordWeergave =
  | { soort: "geen-bord" }                    // tablet hangt (nog) niet aan een bestaand bord
  | { soort: "voor-start" }                   // inschrijven/inchecken
  | { soort: "indeling" }                     // poule-indeling wordt gemaakt
  // poulefase; `huidig` = de poulewedstrijd die nu op dit bord gespeeld wordt (alleen zinvol met een tablet)
  | { soort: "poules"; poules: { naam: string; klaar: boolean; schema: PouleRegel[]; stand: PouleStandRegel[] | null }[]; huidig: BordWedstrijd | null }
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
  const legs = d == null ? st.settings.bestOfPool : bestOfVoor(st.settings, d);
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

/**
 * Knock-out na "ongedaan" aan de wedstrijdtafel: de wedstrijd `sleutel` (deelnemers `a` en `b`) loopt al op bord `n`,
 * maar de stand zet daar iets anders neer, of niets. Staat die wedstrijd in de stand nog precies zo (speelbaar, geen
 * winnaar, dezelfde deelnemers) en op geen enkel bord, dan zet deze functie hem terug op bord `n`. Een wedstrijd die
 * daar stond, gaat terug in de wachtrij (koRefresh zet hem op het eerstvolgende vrije bord).
 * Hangt de lopende wedstrijd af van de ongedane uitslag, dan klopt hij niet meer en verandert er niets.
 * Geeft true als de stand is aangepast. Puur: de aanroeper slaat de stand op.
 */
export function koLopendTerugzetten(st: Stand, n: number, sleutel: string, a: string, b: string): boolean {
  const ko = st.ko;
  if (st.phase !== "knockout" || !ko) return false;
  const bord = ko.boards.find((x) => x.n === n);
  if (!bord || bord.off || bord.matchId === sleutel) return false;
  const d = koResolve(st).map[sleutel];
  if (!d || !d.ready || d.bye || d.winner) return false;
  const [p, q] = d.players;
  if (!((p === a && q === b) || (p === b && q === a))) return false;
  if (ko.boards.some((x) => x.matchId === sleutel)) return false;
  // de deelnemers mogen niet al ergens anders op een bord staan
  const res = koResolve(st);
  for (const x of ko.boards) {
    if (x.n === n || !x.matchId) continue;
    if (res.map[x.matchId]?.players.some((pid) => pid === a || pid === b)) return false;
  }
  if (bord.matchId) {
    const m = ko.m[bord.matchId];
    if (m) { m.board = null; m.slip = false; m.playing = false; if (!m.winner && m.tellerAuto !== false) m.teller = null; }
  }
  const m = (ko.m[sleutel] = ko.m[sleutel] || {});
  bord.matchId = sleutel; m.board = n; m.slip = false; m.playing = false;
  if (m.tellerAuto !== false) { m.teller = null; m.tellerRule = false; }
  koRefresh(st);
  return bord.matchId === sleutel;
}

/** Wat bord `n` nu moet tonen. `stand` null = het toernooi is nog niet gestart.
 *  `actief`: sleutel van de poulewedstrijd die op dit bord al begonnen is. Die blijft staan zolang hij open is,
 *  ook als de wedstrijdtafel intussen een eerdere uitslag ongedaan maakt (die komt daarna weer aan de beurt). */
export function bordWeergave(st: Stand | null | undefined, n: number | null, startscore = 501, formats?: Formats | null, actief?: string | null): BordWeergave {
  if (!st || !Array.isArray(st.players) || st.phase === "register") return { soort: "voor-start" };
  if (n == null || n < 1 || n > st.settings.boards) return { soort: "geen-bord" };
  if (st.phase === "pools") return { soort: "indeling" };
  if (st.phase === "poolplay") {
    const mijn = st.pools.filter((p) => p.board === n);
    let huidig: BordWedstrijd | null = null;
    const pouleKlaar = (p: (typeof mijn)[number]) => p.players.length > 0 && p.ranking.length === p.players.length;
    const metActief = !!actief && mijn.some((p) => !pouleKlaar(p) && pouleWedstrijden(p).some((w) => !w.uitslag && w.sleutel === actief));
    const poules = mijn.map((p) => {
      const klaar = p.players.length > 0 && p.ranking.length === p.players.length;
      const ws = pouleWedstrijden(p);
      const open = klaar ? undefined : metActief ? ws.find((w) => !w.uitslag && w.sleutel === actief) : ws.find((w) => !w.uitslag);
      if (!huidig && open) {
        huidig = {
          sleutel: open.sleutel,
          ronde: `Poule ${p.name} · wedstrijd ${open.nr} van ${ws.length}`,
          finale: false,
          a: deelnemer(st, open.a),
          b: deelnemer(st, open.b),
          teller: open.teller == null ? null : deelnemer(st, open.teller),
          tellerWaarom: open.teller == null ? "Iemand van buiten de poule telt" : "Volgens het poule-schema",
          format: formatVoor(st, startscore, null, formats),
        };
      }
      const metUitslag = ws.some((w) => w.uitslag);
      return {
        naam: p.name,
        klaar,
        // stand uit de uitslagen (alleen als er op de tablet gespeeld is)
        stand: metUitslag ? pouleStand(p, tiebreakersVan(st)).rijen.map((r) => ({
          plek: r.plek, naam: deelnemer(st, r.id).naam, gewonnen: r.gewonnen, verloren: r.verloren, saldo: r.saldo,
        })) : null,
        schema: ws.map((g) => ({
          nr: g.nr,
          sleutel: g.sleutel,
          a: deelnemer(st, g.a).naam,
          b: deelnemer(st, g.b).naam,
          teller: g.teller == null ? null : deelnemer(st, g.teller).naam,
          uitslag: g.uitslag ? uitslagTekst(g.uitslag, g.a) : null,
          winnaar: g.uitslag ? deelnemer(st, g.uitslag.w).naam : null,
        })),
      };
    });
    return { soort: "poules", poules, huidig };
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
