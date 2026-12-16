import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { haalToernooi } from "@/lib/toernooi-data";
import { INSCHRIJVING_VELDEN, type Inschrijving } from "@/lib/inschrijving";
import { Incheckscherm } from "@/components/incheckscherm";
import { bedragPerDeelnemer } from "@/lib/toernooi";

export const metadata = { title: "Inchecken" };

export default async function Inchecken({ params }: PageProps<"/toernooien/[id]/inchecken">) {
  await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const supabase = await maakServerClient();
  const { data } = await supabase.from("inschrijvingen").select(INSCHRIJVING_VELDEN).eq("toernooi_id", id).returns<Inschrijving[]>();
  return <Incheckscherm toernooiId={id} begin={data ?? []} inschrijfgeld={bedragPerDeelnemer(t)} koppels={t.type === "koppels"} />;
}
