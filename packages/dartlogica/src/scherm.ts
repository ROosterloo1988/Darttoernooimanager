/* Publieksscherm: welke pagina's er getoond worden en wat erop staat.
   Puur rekenwerk op de stand (zelfde JSON als de offline app), zodat het los te testen is. */
import {
  koBracketState, koKlaar, koPrio, koResolve, log2, pouleAf, range, roundName, schemaTitel,
  type Afgeleid, type SchemaKey, type Stand, type Wedstrijd,
} from "./index.ts";

export type Thema = "donker" | "blauw" | "groen" | "rood";
export type SchermInstellingen = {
  wisseltijd: number; nu_en_straks: boolean;
  sponsorbalk: boolean; sponsorbalk_stijl: "wisselen" | "schuiven";
  sponsorscherm: boolean; sponsorscherm_elke: number; sponsorscherm_duur: number;
  thema: Thema; accent: string;
  live_borden: boolean;                      // v2: pagina "Live borden" (alleen als er op tablets gespeeld wordt)
  flightboard_logo: boolean;                 // klein Flightboard-logo rechtsboven
};
export const STANDAARD_SCHERM: SchermInstellingen = {
  wisseltijd: 20, nu_en_straks: true,
  sponsorbalk: true, sponsorbalk_stijl: "wisselen",
  sponsorscherm: true, sponsorscherm_elke: 3, sponsorscherm_duur: 10,
  thema: "donker", accent: "#ffffff",
  live_borden: true,
  flightboard_logo: true,
};
export const THEMAS: { id: Thema; naam: string; kleur: string }[] = [
  { id: "donker", naam: "Donker", kleur: "#070b10" },
  { id: "blauw", naam: "Nachtblauw", kleur: "#081631" },
  { id: "groen", naam: "Dartbord-groen", kleur: "#06231a" },
  { id: "rood", naam: "Bordeaux", kleur: "#2a0710" },
];
/** Instellingen uit de database aanvullen met standaardwaarden (oudere toernooien missen nieuwe sleutels). */
export const schermInstellingen = (s: Partial<SchermInstellingen> | null | undefined): SchermInstellingen => ({ ...STANDAARD_SCHERM, ...(s ?? {}) });

/** Wordt na deze wissel (1, 2, 3, …) het sponsorscherm tussendoor getoond? */
export const sponsorschermNa = (wissel: number, inst: SchermInstellingen, aantalSponsoren: number): boolean =>
  inst.sponsorscherm && aantalSponsoren > 0 && wissel > 0 && wissel % Math.max(1, inst.sponsorscherm_elke) === 0;

export type Pagina =
  | { soort: "welkom"; id: string; titel: string }
  | { soort: "indeling"; id: string; titel: string }
  | { soort: "poules"; id: string; titel: string; poules: number[] }
  | { soort: "schema"; id: string; titel: string; key: SchemaKey; start: number; deel: number; delen: number }
  | { soort: "nu"; id: string; titel: string }
  | { soort: "winnaars"; id: string; titel: string }
  | { soort: "live"; id: string; titel: string };

/** Maximaal aantal wedstrijden per kolom op één schermpagina (zo blijven namen op afstand leesbaar). */
export const MAX_PER_KOLOM = 8;
/** Maximaal aantal poules per schermpagina. */
export const MAX_POULES = 12;

export function isLegeStand(st: unknown): boolean {
  return !st || typeof st !== "object" || !("phase" in (st as object));
}

/** Hoe een schema op het scherm komt.
    start: eerste ronde die getoond wordt. Bij grote schema's vallen rondes die helemaal gespeeld zijn weg
    (kleine rondes blijven altijd staan). delen: in hoeveel pagina's (helften, kwarten) het schema getoond wordt. */
export function schemaBeeld(res: Afgeleid, key: SchemaKey, size: number): { start: number; delen: number } {
  const R = log2(size);
  const open = res.list.filter((d) => d.br === key && !d.third && !d.bye && !d.winner).map((d) => d.r);
  let start = open.length ? Math.min(...open) : R;
  while (start > 0 && (size >> start) <= MAX_PER_KOLOM) start--;
  start = Math.min(start, R - 1);
  const n = size >> (start + 1);
  return { start, delen: n > MAX_PER_KOLOM ? n / MAX_PER_KOLOM : 1 };
}

/** Wedstrijden van ronde r die in deel `deel` (van `delen`) van het schema staan. */
export function wedstrijdenInDeel(res: Afgeleid, key: SchemaKey, size: number, r: number, deel: number, delen: number): Wedstrijd[] {
  const n = size >> (r + 1);
  const alle = res.list.filter((d) => d.br === key && d.r === r && !d.third);
  if (delen <= 1 || n < delen) return alle;
  const per = n / delen;
  return alle.filter((d) => Math.floor(d.i / per) === deel);
}

/** Rondes die getoond worden, vanaf `start`. */
export const schemaRondes = (size: number, start = 0): number[] => range(log2(size)).filter((r) => r >= start);

/** De pagina's waar het scherm langs wisselt, afhankelijk van de fase van het toernooi. */
export function schermPaginas(status: string, stand: unknown, inst: SchermInstellingen = STANDAARD_SCHERM, liveBorden = 0): Pagina[] {
  // v2: "Live borden" achteraan, zolang er op tablets gespeeld wordt
  const live: Pagina[] = inst.live_borden && liveBorden > 0 ? [{ soort: "live", id: "live", titel: "Live borden" }] : [];
  if (isLegeStand(stand) || (stand as Stand).phase === "register") return [{ soort: "welkom", id: "welkom", titel: status === "afgerond" ? "Afgelopen" : "Welkom" }];
  const st = stand as Stand;
  if (st.phase === "pools") return [{ soort: "indeling", id: "indeling", titel: "Poule-indeling" }];
  if (st.phase === "poolplay" || !st.ko) {
    const n = st.pools.length, paginas = Math.max(1, Math.ceil(n / MAX_POULES));
    const per = Math.ceil(n / paginas);
    return [...range(paginas).map((k): Pagina => ({
      soort: "poules", id: "poules-" + k, titel: "Poules" + (paginas > 1 ? ` (${k + 1}/${paginas})` : ""),
      poules: range(n).slice(k * per, (k + 1) * per),
    })), ...(st.phase === "poolplay" ? live : [])];
  }
  const res = koResolve(st);
  const schemas: Pagina[] = [];
  for (const key of ["W", "L"] as const) {
    const br = st.ko.brackets[key]; if (!br) continue;
    const { start, delen } = br.size < 2 ? { start: 0, delen: 1 } : schemaBeeld(res, key, br.size);
    for (let deel = 0; deel < delen; deel++) {
      const naam = delen === 2 ? (deel === 0 ? "bovenste helft" : "onderste helft") : `deel ${deel + 1} van ${delen}`;
      schemas.push({ soort: "schema", id: key + "-" + deel, titel: schemaTitel(key) + (delen > 1 ? " – " + naam : ""), key, start, deel, delen });
    }
  }
  const klaar = koKlaar(st);
  const uit: Pagina[] = [];
  if (klaar) uit.push({ soort: "winnaars", id: "winnaars", titel: "Winnaars" });
  uit.push(...schemas);
  if (!klaar && inst.nu_en_straks && res.list.some((d) => !d.bye)) uit.push({ soort: "nu", id: "nu", titel: "Nu en straks" });
  if (!klaar) uit.push(...live);
  return uit;
}

/** Duur van een pagina in seconden. De winnaars blijven twee keer zo lang staan. */
export const paginaDuur = (p: Pagina, inst: SchermInstellingen): number => (p.soort === "winnaars" ? 2 : 1) * inst.wisseltijd;

/** Wachtrij: wedstrijden die klaar zijn om te spelen maar nog geen bord hebben, in de volgorde van de wedstrijdtafel. */
export function wachtrij(res: Afgeleid): Wedstrijd[] {
  return res.list.filter((d) => d.status === "gereed").sort(koPrio);
}

/** Wat er nu op elk bord gebeurt. */
export function bordenNu(st: Stand, res: Afgeleid): { n: number; uit: boolean; wedstrijd: Wedstrijd | null }[] {
  if (!st.ko) return [];
  return st.ko.boards.map((b) => ({ n: b.n, uit: b.off, wedstrijd: b.matchId ? res.map[b.matchId] ?? null : null }));
}

/** Waarom een wedstrijd uit de wachtrij nog niet op een bord staat: een speler speelt of telt nog elders. */
export function wachtOp(st: Stand, res: Afgeleid, d: Wedstrijd): { pid: string; bord: number; rol: "speelt" | "telt" } | null {
  if (!st.ko) return null;
  for (const b of st.ko.boards) {
    if (!b.matchId) continue;
    const m = res.map[b.matchId]; if (!m) continue;
    for (const p of d.players) {
      if (p == null) continue;
      if (m.players.includes(p)) return { pid: p, bord: b.n, rol: "speelt" };
      if (m.meta?.teller === p) return { pid: p, bord: b.n, rol: "telt" };
    }
  }
  return null;
}

/** Positie in de wachtrij per wedstrijd-id (1 = eerstvolgende). */
export function wachtPositie(res: Afgeleid): Record<string, number> {
  const pos: Record<string, number> = {};
  wachtrij(res).forEach((d, k) => { pos[d.id] = k + 1; });
  return pos;
}

/** Winnaars per schema voor de slotpagina. */
export function winnaarsOverzicht(st: Stand): { key: SchemaKey; titel: string; plekken: { plek: number; pid: string }[] }[] {
  if (!st.ko) return [];
  const res = koResolve(st);
  const uit: { key: SchemaKey; titel: string; plekken: { plek: number; pid: string }[] }[] = [];
  for (const key of ["W", "L"] as const) {
    const bs = koBracketState(st, res, key); if (!bs) continue;
    const plekken = ([[1, bs.champion], [2, bs.second], [3, bs.third], [4, bs.fourth]] as [number, string | null][])
      .filter(([, p]) => p != null).map(([plek, pid]) => ({ plek, pid: pid as string }));
    uit.push({ key, titel: schemaTitel(key), plekken });
  }
  return uit;
}

/** Poule-status voor het scherm. */
export const pouleKlaar = pouleAf;
export const rondeNaam = roundName;
