import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { toernooiBijwerken } from "@/lib/acties/toernooien";
import { ToernooiFormulier } from "@/components/toernooi-formulier";
import { Meldingen } from "@/components/meldingen";
import { STANDAARD_DOORGANG, STANDAARD_FORMAT } from "@/lib/toernooi";
import { siteUrl } from "@/lib/veilig";
import { zonderProtocol } from "@/lib/links";
import { maakServerClient } from "@/lib/supabase/server";

export const metadata = { title: "Toernooi bewerken" };

export default async function Bewerken({ params, searchParams }: PageProps<"/toernooien/[id]/bewerken">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const sp = await searchParams;
  const t = await haalToernooi(id);
  if (!t) notFound();
  if (t.eigenaar_id !== p.id) redirect(`/toernooien/${id}`);
  const supabase = await maakServerClient();
  const { count } = await supabase.from("inschrijvingen").select("id", { count: "exact", head: true }).eq("toernooi_id", id);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center gap-3"><h2 className="text-xl font-bold">Toernooi bewerken</h2><Link className="link" href={`/toernooien/${id}`}>Annuleren</Link></div>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <ToernooiFormulier
        waarden={{ ...t, speelformat: { ...STANDAARD_FORMAT, ...t.speelformat }, doorgang: { ...STANDAARD_DOORGANG, ...t.doorgang } }}
        actie={toernooiBijwerken.bind(null, id)}
        knop="Wijzigingen opslaan"
        metStatus
        korteLink={{ site: zonderProtocol(siteUrl()), naam: t.korte_naam }}
        typeVast={(count ?? 0) > 0}
      />
    </div>
  );
}
