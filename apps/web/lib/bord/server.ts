import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { bordWeergave, koLopendTerugzetten, type Formats, type X01Format } from "@dart/logica/bord";
import { koResolve, koSetWinner, normaliseer, spelerNaam, type Stand } from "@dart/logica";
import { ledenVan } from "@dart/logica/deelnemers";
import { x01Toestand, type X01Invoer } from "@dart/logica/x01";
import { leesPouleSleutel, pouleUitslagZetten } from "@dart/logica/poulestand";
import { wedstrijdRegels } from "@dart/logica/statistieken";
import { liveBord } from "@dart/logica/live";
import { liveMelden } from "@/lib/live";
import { maakAdminClient } from "@/lib/supabase/admin";
import type { BeurtenAntwoord, BeurtenVerzoek, BordAntwoord, BordFout, BordWedstrijdRij } from "./types";

/*
 * Server van de bordtablet. Een tablet heeft geen account maar een apparaattoken (Authorization: Bearer).
 * Alleen de sha256 gaat naar de database; de functies bord_api_* (alleen voor de service-rol) bepalen
 * daaruit apparaat, toernooi en bord. Zo kan een tablet nooit iets op een ander bord doen.
 */

export const nieuwToken = (): string => randomBytes(32).toString("base64url");
export const tokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

export function fout(status: number, tekst: string, extra: Partial<BordFout> = {}) {
  return NextResponse.json({ fout: tekst, ...extra } satisfies BordFout, { status, headers: { "Cache-Control": "no-store" } });
}

export function adminOfFout() {
  const sb = maakAdminClient();
  return sb ?? null;
}
export const GEEN_SLEUTEL = "De server is niet goed ingesteld (SUPABASE_SERVICE_ROLE_KEY ontbreekt).";

/** Token uit de header; null als er geen (geldig ogend) token is. */
export function tokenUit(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(h.trim());
  return m ? m[1] : null;
}

/** Eenvoudige rem op het raden van koppelcodes: per adres hoogstens 20 pogingen per 10 minuten. */
const pogingen = new Map<string, { n: number; tot: number }>();
export function teVaak(sleutel: string, max = 20, ms = 10 * 60_000): boolean {
  const nu = Date.now();
  if (pogingen.size > 5000) for (const [k, v] of pogingen) if (v.tot < nu) pogingen.delete(k);
  const p = pogingen.get(sleutel);
  if (!p || p.tot < nu) { pogingen.set(sleutel, { n: 1, tot: nu + ms }); return false; }
  p.n++;
  return p.n > max;
}

type Ruw = {
  apparaat: { id: string; naam: string; bord: number | null; kanaal: string };
  toernooi: { id: string; naam: string; status: string; type: "enkel" | "koppels"; modus: string; speelformat: { startscore?: number } | null; formats: Formats | null };
  bord_modus: "tablet" | "handmatig" | null;
  stand: Stand | null;
  personen: Record<string, string> | null;
};

/** Status van de tablet zoals hij in bord_apparaten.status komt: alleen bekende velden, begrensd. */
export type TabletStatus = {
  online?: boolean; zichtbaar?: boolean; scherm?: string | null; sleutel?: string | null;
  wedstrijd?: string; stand?: string | null; wachtrij?: number; bevestigen?: boolean; sync?: string | null;
};
export function schoneStatus(x: unknown): TabletStatus | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const s = x as Record<string, unknown>;
  const tekst = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : v === null ? null : undefined);
  const uit: TabletStatus = {};
  if (typeof s.online === "boolean") uit.online = s.online;
  if (typeof s.zichtbaar === "boolean") uit.zichtbaar = s.zichtbaar;
  if (tekst(s.scherm, 20) !== undefined) uit.scherm = tekst(s.scherm, 20);
  if (tekst(s.sleutel, 80) !== undefined) uit.sleutel = tekst(s.sleutel, 80);
  if (typeof s.wedstrijd === "string" && /^[0-9a-f-]{36}$/.test(s.wedstrijd)) uit.wedstrijd = s.wedstrijd;
  if (tekst(s.stand, 80) !== undefined) uit.stand = tekst(s.stand, 80);
  if (typeof s.wachtrij === "number" && Number.isFinite(s.wachtrij)) uit.wachtrij = Math.max(0, Math.min(9999, Math.round(s.wachtrij)));
  if (typeof s.bevestigen === "boolean") uit.bevestigen = s.bevestigen;
  if (typeof s.sync === "string" && !Number.isNaN(Date.parse(s.sync))) uit.sync = new Date(s.sync).toISOString();
  return uit;
}

/**
 * Bord van deze tablet ophalen en de wedstrijd die de stand op het bord zet klaarzetten.
 * null = token onbekend of ontkoppeld.
 */
export async function bordVoorTablet(token: string, status: unknown): Promise<BordAntwoord | null> {
  const sb = maakAdminClient();
  if (!sb) throw new Error(GEEN_SLEUTEL);
  const hash = tokenHash(token);
  const { data, error } = await sb.rpc("bord_api_ophalen", { p_token_hash: hash, p_status: schoneStatus(status) });
  if (error) throw new Error(error.message);
  if (!data) return null;
  const r = data as Ruw;
  const startscore = Number(r.toernooi.speelformat?.startscore) || 501;
  const afgerond = r.toernooi.status === "afgerond";
  let stand = r.toernooi.status === "bezig" || afgerond ? r.stand : null;
  // knock-out: een wedstrijd die op dit bord al loopt, blijft staan (ook na "ongedaan" aan de tafel)
  if (stand?.phase === "knockout" && r.apparaat.bord != null && r.bord_modus === "tablet" && !afgerond) {
    stand = (await koLopendBewaren(sb, hash, r.toernooi.id, r.apparaat.bord)) ?? stand;
  }
  // poules: een wedstrijd die op dit bord al begonnen is, blijft staan (ook na "ongedaan" aan de tafel)
  let actief: string | null = null;
  if (stand?.phase === "poolplay" && r.apparaat.bord != null && !afgerond) {
    const { data: lopend } = await sb.from("wedstrijden").select("sleutel")
      .eq("toernooi_id", r.toernooi.id).eq("bord", r.apparaat.bord).in("status", ["bezig", "uitgespeeld"]).like("sleutel", "P:%")
      .order("aangemaakt_op", { ascending: false }).limit(1);
    actief = lopend?.[0]?.sleutel ?? null;
  }
  const weergave = afgerond ? ({ soort: "klaar" } as const) : bordWeergave(stand, r.apparaat.bord, startscore, r.toernooi.formats, actief);

  let wedstrijd: BordWedstrijdRij | null = null;
  if (r.apparaat.bord != null && r.bord_modus === "tablet" && !afgerond) {
    const w = weergave.soort === "wedstrijd" ? weergave.wedstrijd : weergave.soort === "poules" ? weergave.huidig : null;
    const { data: rij, error: e2 } = await sb.rpc("bord_api_klaarzetten", {
      p_token_hash: hash,
      p_sleutel: w?.sleutel ?? null,
      p_a: w?.a.id ?? null,
      p_b: w?.b.id ?? null,
      p_format: (w?.format ?? null) as X01Format | null,
      p_teller: w?.teller?.id ?? null,
    });
    if (e2) throw new Error(e2.message);
    wedstrijd = (rij as BordWedstrijdRij | null) ?? null;
  }
  return {
    apparaat: { id: r.apparaat.id, naam: r.apparaat.naam, bord: r.apparaat.bord },
    kanaal: r.apparaat.kanaal,
    toernooi: { naam: r.toernooi.naam, type: r.toernooi.type, status: r.toernooi.status },
    bordModus: r.bord_modus,
    weergave,
    wedstrijd,
    personen: r.personen ?? {},
    serverTijd: new Date().toISOString(),
  };
}

/** Zie koLopendTerugzetten. Geeft de verse stand terug (aangepast of niet), of null als er geen lopende wedstrijd is.
 *  Altijd de verse stand: liep een tweede verzoek van deze tablet tegelijk en zette dat de wedstrijd al terug, dan
 *  mag dit verzoek niet verder met de oude stand van bord_api_ophalen (dan zou klaarzetten hem alsnog annuleren). */
async function koLopendBewaren(sb: NonNullable<ReturnType<typeof maakAdminClient>>, hash: string, toernooi: string, bord: number): Promise<Stand | null> {
  const { data: lopend } = await sb.from("wedstrijden").select("id, sleutel, deelnemer_a, deelnemer_b")
    .eq("toernooi_id", toernooi).eq("bord", bord).in("status", ["bezig", "uitgespeeld"]).not("sleutel", "like", "P:%")
    .order("aangemaakt_op", { ascending: false }).limit(1);
  const w = lopend?.[0];
  if (!w) return null;
  for (let poging = 0; poging < 3; poging++) {
    const { data: rij } = await sb.from("toernooi_stand").select("stand, versie").eq("toernooi_id", toernooi).maybeSingle();
    if (!rij?.stand) return null;
    const vers = rij.stand as Stand;
    const st = normaliseer(structuredClone(vers));
    if (!koLopendTerugzetten(st, bord, w.sleutel, w.deelnemer_a, w.deelnemer_b)) return vers;
    const { data, error } = await sb.rpc("bord_api_ko_terugzetten", { p_token_hash: hash, p_wedstrijd: w.id, p_versie: rij.versie, p_stand: st });
    if (error) { console.error("knock-out terugzetten:", error.message); return vers; }
    if ((data as { ok: boolean }).ok) return st;
    if ((data as { reden?: string }).reden !== "versie") return vers;
  }
  return null;
}

/* ---------------- fase 4: beurten en bevestigen ---------------- */

type Info = { wedstrijd: BordWedstrijdRij; stand: Stand | null; versie: number; bord: number };

async function info(sb: NonNullable<ReturnType<typeof maakAdminClient>>, hash: string, wedstrijd: string): Promise<Info> {
  const { data, error } = await sb.rpc("bord_api_bevestig_info", { p_token_hash: hash, p_wedstrijd: wedstrijd });
  if (error) throw new BordApiFout(error.code === "42501" ? 403 : error.code === "28000" ? 401 : 400, error.message);
  return data as Info;
}

export class BordApiFout extends Error {
  constructor(public status: number, bericht: string) { super(bericht); }
}

/** X01-invoer van een wedstrijd: format en spelers (leden) uit de stand. */
function invoer(w: BordWedstrijdRij, st: Stand | null, v: Pick<BeurtenVerzoek, "begint" | "legStarts" | "beurten">): X01Invoer {
  const partij = (id: string) => ({ id, leden: st ? ledenVan(st, id) : [id] });
  return { format: w.format, a: partij(w.deelnemer_a), b: partij(w.deelnemer_b), begint: v.begint, legStarts: v.legStarts, beurten: v.beurten };
}

/**
 * Staat deze wedstrijd nog op het bord volgens de toernooistand? Zo niet (de wedstrijdtafel heeft de uitslag
 * ingevoerd of de wedstrijd verplaatst terwijl de tablet bijv. offline was), dan eerst het bord opnieuw
 * klaarzetten: de wedstrijd vervalt en de tablet krijgt daarna een duidelijk antwoord ("vervallen").
 */
async function nogOpBord(token: string, w: BordWedstrijdRij, stand: Stand | null, bord: number): Promise<boolean> {
  if (!stand || !["klaar", "bezig", "uitgespeeld"].includes(w.status)) return true;
  const g = bordWeergave(normaliseer(stand), bord, 501, null, w.status === "bezig" || w.status === "uitgespeeld" ? w.sleutel : null);
  const nu = g.soort === "wedstrijd" ? g.wedstrijd.sleutel : g.soort === "poules" ? g.huidig?.sleutel ?? null : null;
  if (nu === w.sleutel) return true;
  // klaarzetten annuleert de wedstrijd als hij er niet meer hoort; een lopende knock-outwedstrijd kan ook terugkomen
  const na = await bordVoorTablet(token, null);
  return na?.wedstrijd?.id === w.id && na.wedstrijd.status !== "geannuleerd";
}

/** Beurten van de tablet narekenen en opslaan. */
export async function beurtenOpslaan(token: string, v: BeurtenVerzoek): Promise<BeurtenAntwoord> {
  const sb = maakAdminClient();
  if (!sb) throw new Error(GEEN_SLEUTEL);
  const hash = tokenHash(token);
  const { wedstrijd: w, stand, bord } = await info(sb, hash, v.wedstrijd);
  await nogOpBord(token, w, stand, bord);
  const inv = invoer(w, stand, v);
  const t = x01Toestand(inv);
  if (t.fouten.length) throw new BordApiFout(400, t.fouten[0]);
  const berekend = new Map(t.legs.flatMap((l) => l.beurten).map((b) => [b.id, b]));
  const beurten = v.beurten.map((b) => {
    const x = berekend.get(b.id);
    return {
      id: b.id, set_nr: b.set, leg_nr: b.leg, volgnr: b.nr, deelnemer: b.deelnemer, persoon_id: b.persoon, score: b.score,
      rest_voor: x?.restVoor ?? 0, bust: x?.bust ?? false, uitgegooid: x?.uit ?? false, darts: x?.dartsTeller ?? 3,
      darts_op_dubbel: b.dubbel ?? null, ongedaan: !!b.ongedaan || !x,
    };
  });
  const legs = t.legs.map((l) => ({
    set_nr: l.set, leg_nr: l.leg, begint: l.begint, startspelers: l.startspelers ?? {}, winnaar: l.winnaar,
    darts: l.winnaar ? l.darts[l.winnaar] : null,
  }));
  const actief = v.beurten.some((b) => !b.ongedaan);
  const uitkomst = {
    status: t.klaar ? "uitgespeeld" : v.begint || actief ? "bezig" : "klaar",
    winnaar: t.winnaar,
    legs_a: t.legsTotaal[w.deelnemer_a] ?? 0, legs_b: t.legsTotaal[w.deelnemer_b] ?? 0,
    sets_a: t.setsGewonnen[w.deelnemer_a] ?? 0, sets_b: t.setsGewonnen[w.deelnemer_b] ?? 0,
  };
  const { data, error } = await sb.rpc("bord_api_beurten", {
    p_token_hash: hash, p_wedstrijd: v.wedstrijd, p_versie: v.versie, p_begint: v.begint,
    p_legs: legs, p_beurten: beurten, p_uitkomst: uitkomst,
  });
  if (error) throw new BordApiFout(error.code === "42501" ? 403 : 400, error.message);
  const antwoord = data as BeurtenAntwoord;
  if (antwoord.ok) {
    // statistieken volgen de beurten (ook na ongedaan maken en correcties); een fout hier houdt het scoren niet op
    const regels = wedstrijdRegels(t, w.format, { [inv.a.id]: inv.a.leden, [inv.b.id]: inv.b.leden });
    const { error: e2 } = await sb.rpc("bord_api_statistieken", { p_token_hash: hash, p_wedstrijd: v.wedstrijd, p_regels: regels });
    if (e2) console.error("statistieken opslaan:", e2.message);
    // live meekijken: korte stand van het bord (gebundeld, ~1 per seconde)
    const nw = antwoord.wedstrijd;
    liveMelden(nw.toernooi_id, liveBord({ id: nw.id, bord: nw.bord, sleutel: nw.sleutel, a: nw.deelnemer_a, b: nw.deelnemer_b, format: nw.format, begint: nw.begint, status: nw.status, winnaar: nw.winnaar }, t));
  }
  return antwoord;
}

/** Uitslag bevestigen: winnaar in de toernooistand (knock-out: koSetWinner; poule: de uitslag in de poule),
 *  met versiecontrole en een paar pogingen. */
export async function bevestigen(token: string, wedstrijd: string): Promise<{ ok: true }> {
  const sb = maakAdminClient();
  if (!sb) throw new Error(GEEN_SLEUTEL);
  const hash = tokenHash(token);
  for (let poging = 0; poging < 4; poging++) {
    const { wedstrijd: w, stand, versie, bord } = await info(sb, hash, wedstrijd);
    if (w.status === "bevestigd") return { ok: true };
    if (w.status === "geannuleerd" || (poging === 0 && !(await nogOpBord(token, w, stand, bord)))) {
      throw new BordApiFout(409, "De wedstrijdtafel heeft deze wedstrijd al afgehandeld. De uitslag van de tablet is niet gebruikt.");
    }
    if (w.status !== "uitgespeeld" || !w.winnaar) throw new BordApiFout(409, "Deze wedstrijd is nog niet uitgespeeld.");
    if (!stand) throw new BordApiFout(409, "Het toernooi heeft geen stand.");
    const st = normaliseer(stand);
    if (leesPouleSleutel(w.sleutel)) {
      // poule: uitslag met legs, sets en punten/darts (voor het gemiddelde als tiebreaker)
      const ps = leesPouleSleutel(w.sleutel)!;
      const al = st.pools.find((p) => p.name === ps.poule)?.uitslagen?.[String(ps.nr)];
      if (al && al.w !== w.winnaar) throw new BordApiFout(409, "Voor deze poulewedstrijd staat al een andere uitslag. Vraag de wedstrijdtafel om het te controleren.");
      const t = x01Toestand(invoer(w, st, { begint: w.begint, legStarts: w.legs ?? [], beurten: w.beurten ?? [] }));
      const r = pouleUitslagZetten(st, w.sleutel, {
        a: w.deelnemer_a, b: w.deelnemer_b, w: w.winnaar, la: w.legs_a, lb: w.legs_b,
        ...(w.format.sets > 1 ? { sa: w.sets_a, sb: w.sets_b } : {}),
        pa: t.stats[w.deelnemer_a]?.punten ?? 0, da: t.stats[w.deelnemer_a]?.darts ?? 0,
        pb: t.stats[w.deelnemer_b]?.punten ?? 0, db: t.stats[w.deelnemer_b]?.darts ?? 0,
      });
      if (r !== true) throw new BordApiFout(409, r + " Vraag de wedstrijdtafel om de eindstand aan te tikken.");
    } else {
      if (!st.ko) throw new BordApiFout(409, "De knock-out bestaat niet (meer).");
      const d = koResolve(st).map[w.sleutel];
      if (!d || !d.ready || !d.players.includes(w.deelnemer_a) || !d.players.includes(w.deelnemer_b)) {
        throw new BordApiFout(409, "Deze wedstrijd staat niet meer zo in het schema. Vraag de wedstrijdtafel om de uitslag in te voeren.");
      }
      // de tafel heeft intussen een andere winnaar ingevoerd: niet stil overschrijven
      if (d.winner && d.winner !== w.winnaar) {
        throw new BordApiFout(409, "De wedstrijdtafel heeft voor deze wedstrijd al een andere winnaar ingevoerd. De uitslag van de tablet is niet gebruikt.");
      }
      if (d.winner !== w.winnaar) {
        const r = koSetWinner(st, w.sleutel, w.winnaar);
        if (r !== true) throw new BordApiFout(409, r);
      }
    }
    const verliezer = w.winnaar === w.deelnemer_a ? w.deelnemer_b : w.deelnemer_a;
    const [lw, lv] = w.winnaar === w.deelnemer_a ? [w.legs_a, w.legs_b] : [w.legs_b, w.legs_a];
    const [sw, sv] = w.winnaar === w.deelnemer_a ? [w.sets_a, w.sets_b] : [w.sets_b, w.sets_a];
    const uitslag = w.format.sets > 1 ? `${sw}–${sv} in sets` : `${lw}–${lv}`;
    const poule = leesPouleSleutel(w.sleutel);
    const label = `Bord ${bord} (tablet${poule ? `, poule ${poule.poule}` : ""}): ${spelerNaam(st, w.winnaar)} wint ${uitslag} van ${spelerNaam(st, verliezer)}`;
    const { data, error } = await sb.rpc("bord_api_uitslag", { p_token_hash: hash, p_wedstrijd: wedstrijd, p_versie: versie, p_stand: st, p_label: label });
    if (error) throw new BordApiFout(400, error.message);
    if ((data as { ok: boolean }).ok) return { ok: true };
    // de stand is net gewijzigd (bijv. aan de wedstrijdtafel): opnieuw proberen met de nieuwe stand
  }
  throw new BordApiFout(409, "De toernooistand verandert steeds; probeer het zo opnieuw.");
}
