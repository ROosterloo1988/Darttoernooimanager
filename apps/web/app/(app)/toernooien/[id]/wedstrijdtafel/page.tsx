import { notFound } from "next/navigation";
import { isGeldigeStand, normaliseer, type Stand } from "@dart/logica";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { haalToernooi } from "@/lib/toernooi-data";
import { Wedstrijdtafel } from "@/components/wedstrijdtafel/wedstrijdtafel";
import type { Stap } from "@/lib/wedstrijdtafel/gebruik-stand";

export const metadata = { title: "Wedstrijdtafel" };

export default async function WedstrijdtafelPagina({ params }: PageProps<"/toernooien/[id]/wedstrijdtafel">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const supabase = await maakServerClient();
  const [{ data: rij }, { data: stappen }] = await Promise.all([
    supabase.from("toernooi_stand").select("versie, stand").eq("toernooi_id", id).maybeSingle(),
    supabase.from("toernooi_stappen").select("id, label, op, ongedaan").eq("toernooi_id", id).order("id", { ascending: false }).limit(15),
  ]);
  const stand: Stand | null = rij && isGeldigeStand(rij.stand) ? normaliseer(rij.stand) : null;
  return (
    <Wedstrijdtafel
      key={id}
      info={{ id, naam: t.naam, status: t.status, isEigenaar: t.eigenaar_id === p.id, inschrijvingenUrl: `/toernooien/${id}/inschrijvingen`, incheckenUrl: `/toernooien/${id}/inchecken`, type: t.type }}
      begin={{ versie: rij?.versie ?? 0, stand }}
      beginStappen={(stappen ?? []) as Stap[]}
    />
  );
}
