import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { maakServerClient } from "@/lib/supabase/server";
import { BordenBeheer, type BordRegel } from "@/components/borden-beheer";
import { bordWeergave } from "@dart/logica/bord";
import type { Stand } from "@dart/logica";

export const metadata = { title: "Borden" };

/** Borden en tablets: per bord de modus, de gekoppelde tablet en wat er nu op staat. */
export default async function BordenPagina({ params }: PageProps<"/toernooien/[id]/borden">) {
  await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const supabase = await maakServerClient();
  const [{ data: standRij }, { data: borden }, { data: apparaten }, { data: lopend }] = await Promise.all([
    supabase.from("toernooi_stand").select("stand").eq("toernooi_id", id).maybeSingle<{ stand: Stand }>(),
    supabase.from("toernooi_borden").select("nummer, modus").eq("toernooi_id", id),
    supabase.from("bord_apparaten").select("id, bord, naam, gekoppeld_op, laatst_gezien, status").eq("toernooi_id", id).is("ontkoppeld_op", null).order("gekoppeld_op"),
    // poulewedstrijden die al begonnen zijn: die blijven op hun bord staan (zoals op de tablet)
    supabase.from("wedstrijden").select("bord, sleutel").eq("toernooi_id", id).in("status", ["bezig", "uitgespeeld"]).like("sleutel", "P:%"),
  ]);
  const stand = t.status === "bezig" ? standRij?.stand ?? null : null;
  const aantal = stand?.settings?.boards ?? t.borden;
  const startscore = Number(t.speelformat?.startscore) || 501;
  const regels: BordRegel[] = Array.from({ length: aantal }, (_, i) => {
    const n = i + 1;
    const w = bordWeergave(stand, n, startscore, null, lopend?.find((x) => x.bord === n)?.sleutel ?? null);
    return {
      nummer: n,
      modus: (borden?.find((b) => b.nummer === n)?.modus as "tablet" | "handmatig" | undefined) ?? t.modus,
      uitzondering: !!borden?.find((b) => b.nummer === n),
      nu: w.soort === "wedstrijd" ? `${w.wedstrijd.a.naam} – ${w.wedstrijd.b.naam}`
        : w.soort === "poules" && w.huidig ? `${w.huidig.a.naam} – ${w.huidig.b.naam} (poule)`
        : w.soort === "bord-uit" ? "Bord staat uit" : w.soort === "wachten" ? "Wacht op een wedstrijd" : null,
      apparaat: (apparaten ?? []).find((a) => a.bord === n) ?? null,
    };
  });
  const zonderBord = (apparaten ?? []).filter((a) => a.bord == null || a.bord > aantal);
  return <BordenBeheer toernooi={id} modus={t.modus} regels={regels} zonderBord={zonderBord} aantal={aantal} />;
}
