import "server-only";
/*
 * Statistieken lezen voor de pagina's (v2 fase 7). De getallen staan per wedstrijd in wedstrijd_statistieken
 * (geschreven bij elke opgeslagen beurtenlijst). Alleen bevestigde wedstrijden tellen. Ontbreken de regels van
 * een bevestigde wedstrijd (bijv. van vóór de migratie), dan rekent de server ze hier uit de beurten na.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { koResolve, normaliseer, spelerNaam, wedstrijdLabel, type Stand } from "@dart/logica";
import { ledenVan } from "@dart/logica/deelnemers";
import { leesPouleSleutel } from "@dart/logica/poulestand";
import { x01Toestand, type Beurt, type LegStart } from "@dart/logica/x01";
import type { X01Format } from "@dart/logica/bord";
import { wedstrijdRegels, type StatRegel } from "@dart/logica/statistieken";
import { maakAdminClient } from "@/lib/supabase/admin";

export type DbRegel = StatRegel & { wedstrijd_id: string; toernooi_id: string; persoon_id: string | null };
export type Gespeeld = {
  id: string; sleutel: string; bord: number | null; label: string;
  a: string; b: string; winnaar: string | null; uitslag: string; bevestigd_op: string | null;
};

const KOLOMMEN = "wedstrijd_id, toernooi_id, deelnemer, persoon_id, punten, darts, first9_punten, first9_darts, n180, n140, n100, hoogste_finish, checkouts, darts_op_dubbel, kortste_leg, legs_gewonnen";
export const naarRegel = (r: Omit<DbRegel, "persoon">): DbRegel => ({ ...r, persoon: r.persoon_id });

type WedRij = {
  id: string; sleutel: string; bord: number | null; deelnemer_a: string; deelnemer_b: string; winnaar: string | null;
  legs_a: number; legs_b: number; sets_a: number; sets_b: number; format: X01Format; begint: string | null; bevestigd_op: string | null;
};

/** Regels van bevestigde wedstrijden zonder statistieken alsnog uitrekenen (service-rol; stil bij een fout). */
async function aanvullen(wedstrijden: WedRij[], stand: Stand | null): Promise<DbRegel[]> {
  const sb = maakAdminClient();
  if (!sb || !wedstrijden.length) return [];
  const ids = wedstrijden.map((w) => w.id);
  const [{ data: beurten }, { data: legs }] = await Promise.all([
    sb.from("beurten").select("id, wedstrijd_id, set_nr, leg_nr, volgnr, deelnemer, persoon_id, score, darts, darts_op_dubbel, ongedaan").in("wedstrijd_id", ids),
    sb.from("wedstrijd_legs").select("wedstrijd_id, set_nr, leg_nr, startspelers").in("wedstrijd_id", ids),
  ]);
  const uit: DbRegel[] = [];
  for (const w of wedstrijden) {
    const lijst: Beurt[] = (beurten ?? []).filter((b) => b.wedstrijd_id === w.id).map((b) => ({
      id: b.id, set: b.set_nr, leg: b.leg_nr, nr: b.volgnr, deelnemer: b.deelnemer, persoon: b.persoon_id,
      score: b.score, darts: b.darts, dubbel: b.darts_op_dubbel, ongedaan: b.ongedaan,
    }));
    const starts: LegStart[] = (legs ?? []).filter((l) => l.wedstrijd_id === w.id && l.startspelers && Object.keys(l.startspelers).length)
      .map((l) => ({ set: l.set_nr, leg: l.leg_nr, startspelers: l.startspelers }));
    const lid = (d: string) => (stand ? ledenVan(stand, d) : []).length ? ledenVan(stand!, d) : [d];
    const leden = { [w.deelnemer_a]: lid(w.deelnemer_a), [w.deelnemer_b]: lid(w.deelnemer_b) };
    const t = x01Toestand({ format: w.format, a: { id: w.deelnemer_a, leden: leden[w.deelnemer_a] }, b: { id: w.deelnemer_b, leden: leden[w.deelnemer_b] }, begint: w.begint, legStarts: starts, beurten: lijst });
    if (t.fouten.length) continue;
    const regels = wedstrijdRegels(t, w.format, leden);
    const { error } = await sb.rpc("statistieken_aanvullen", { p_wedstrijd: w.id, p_regels: regels });
    if (error) { console.error("statistieken aanvullen:", error.message); continue; }
    for (const r of regels) uit.push({ ...r, wedstrijd_id: w.id, toernooi_id: "", persoon_id: r.persoon });
  }
  return uit;
}

/** Bevestigde tabletwedstrijden van een toernooi met hun statistiekregels. */
export async function toernooiStatistieken(supabase: SupabaseClient, toernooi: string, stand: Stand | null) {
  const [{ data: w }, { data: r }] = await Promise.all([
    supabase.from("wedstrijden").select("id, sleutel, bord, deelnemer_a, deelnemer_b, winnaar, legs_a, legs_b, sets_a, sets_b, format, begint, bevestigd_op")
      .eq("toernooi_id", toernooi).eq("status", "bevestigd").order("bevestigd_op"),
    supabase.from("wedstrijd_statistieken").select(KOLOMMEN).eq("toernooi_id", toernooi),
  ]);
  const wedstrijden = (w ?? []) as WedRij[];
  const ids = new Set(wedstrijden.map((x) => x.id));
  let regels = ((r ?? []) as Omit<DbRegel, "persoon">[]).filter((x) => ids.has(x.wedstrijd_id)).map(naarRegel);
  const zonder = wedstrijden.filter((x) => !regels.some((y) => y.wedstrijd_id === x.id));
  if (zonder.length) regels = [...regels, ...(await aanvullen(zonder, stand))];

  const st = stand ? normaliseer(stand) : null;
  const ko = st?.ko ? koResolve(st).map : null;
  const gespeeld: Gespeeld[] = wedstrijden.map((x) => {
    const p = leesPouleSleutel(x.sleutel);
    const label = p ? `Poule ${p.poule} · wedstrijd ${p.nr}` : ko?.[x.sleutel] ? wedstrijdLabel(ko[x.sleutel]) : x.sleutel;
    const [wa, wb] = x.winnaar === x.deelnemer_b ? [x.deelnemer_b, x.deelnemer_a] : [x.deelnemer_a, x.deelnemer_b];
    const zetten = x.format.sets > 1;
    const telA = zetten ? (wa === x.deelnemer_a ? x.sets_a : x.sets_b) : (wa === x.deelnemer_a ? x.legs_a : x.legs_b);
    const telB = zetten ? (wb === x.deelnemer_a ? x.sets_a : x.sets_b) : (wb === x.deelnemer_a ? x.legs_a : x.legs_b);
    return {
      id: x.id, sleutel: x.sleutel, bord: x.bord, label, a: x.deelnemer_a, b: x.deelnemer_b, winnaar: x.winnaar,
      uitslag: `${telA}–${telB}${zetten ? " in sets" : ""}`, bevestigd_op: x.bevestigd_op,
    };
  });
  return { gespeeld, regels };
}

/** Namen: deelnemers uit de stand (speler of koppel), personen uit de database. */
export async function namen(supabase: SupabaseClient, stand: Stand | null, regels: StatRegel[]) {
  const st = stand ? normaliseer(stand) : null;
  const personen = [...new Set(regels.map((r) => r.persoon).filter((x): x is string => !!x))];
  const { data } = personen.length ? await supabase.from("personen").select("id, naam").in("id", personen) : { data: [] };
  const p = new Map((data ?? []).map((x) => [x.id as string, x.naam as string]));
  return {
    deelnemer: (id: string) => (st ? spelerNaam(st, id) : null) || p.get(id) || "?",
    persoon: (id: string) => p.get(id) ?? (st ? spelerNaam(st, id) : "?"),
  };
}

/** Statistiekregels van één speler (alleen bevestigde wedstrijden), voor de historie per speler. */
export async function spelerStatistieken(supabase: SupabaseClient, persoon: string) {
  const { data } = await supabase.from("wedstrijd_statistieken")
    .select(KOLOMMEN + ", wedstrijden!inner(status)").eq("persoon_id", persoon).eq("wedstrijden.status", "bevestigd");
  return ((data ?? []) as unknown as Omit<DbRegel, "persoon">[]).map(naarRegel);
}
