import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { toernooiBijwerken } from "@/lib/acties/toernooien";
import { ToernooiFormulier } from "@/components/toernooi-formulier";
import { Meldingen } from "@/components/meldingen";
import { STANDAARD_DOORGANG, STANDAARD_FORMAT, type Toernooi } from "@/lib/toernooi";

export const metadata = { title: "Toernooi bewerken" };

export default async function Bewerken({ params, searchParams }: PageProps<"/toernooien/[id]/bewerken">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const { data: t } = await supabase.from("toernooien").select("*").eq("id", id).maybeSingle<Toernooi>();
  if (!t) notFound();
  if (t.eigenaar_id !== p.id) redirect(`/toernooien/${id}`);
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-2"><Link className="link" href={`/toernooien/${id}`}>← {t.naam}</Link></p>
      <h1 className="mb-4 text-2xl font-bold">Toernooi bewerken</h1>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <ToernooiFormulier
        waarden={{ ...t, speelformat: { ...STANDAARD_FORMAT, ...t.speelformat }, doorgang: { ...STANDAARD_DOORGANG, ...t.doorgang } }}
        actie={toernooiBijwerken.bind(null, id)}
        knop="Wijzigingen opslaan"
        metStatus
      />
    </div>
  );
}
