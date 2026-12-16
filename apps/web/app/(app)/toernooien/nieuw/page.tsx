import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { toernooiAanmaken } from "@/lib/acties/toernooien";
import { ToernooiFormulier } from "@/components/toernooi-formulier";
import { Meldingen } from "@/components/meldingen";
import { STANDAARD_DOORGANG, STANDAARD_FORMAT, type Toernooi, type ToernooiInvoer } from "@/lib/toernooi";

export const metadata = { title: "Nieuw toernooi" };

export default async function NieuwToernooi({ searchParams }: PageProps<"/toernooien/nieuw">) {
  const p = await vereisProfiel();
  const sp = await searchParams;
  const kopieId = typeof sp.kopie === "string" ? sp.kopie : null;
  let bron: Toernooi | null = null;
  if (kopieId) {
    const supabase = await maakServerClient();
    const { data } = await supabase.from("toernooien").select("*").eq("id", kopieId).eq("eigenaar_id", p.id).maybeSingle<Toernooi>();
    bron = data;
  }
  const waarden: ToernooiInvoer = bron
    ? {
        naam: bron.naam, datum: "", starttijd: bron.starttijd, locatie: bron.locatie, borden: bron.borden,
        max_deelnemers: bron.max_deelnemers, inschrijfgeld_centen: bron.inschrijfgeld_centen, inschrijving_sluit_op: null,
        opgeven_naam: bron.opgeven_naam, opgeven_telefoon: bron.opgeven_telefoon, poster_opmerking: bron.poster_opmerking,
        type: bron.type, modus: bron.modus, inschrijfgeld_per: bron.inschrijfgeld_per,
        speelformat: { ...STANDAARD_FORMAT, ...bron.speelformat }, formats: bron.formats ?? {}, doorgang: { ...STANDAARD_DOORGANG, ...bron.doorgang }, status: "concept",
      }
    : {
        naam: "", datum: "", starttijd: null, locatie: "", borden: 4, max_deelnemers: null, inschrijfgeld_centen: 0,
        inschrijving_sluit_op: null, opgeven_naam: null, opgeven_telefoon: null, poster_opmerking: null, type: "enkel", modus: "handmatig", inschrijfgeld_per: "deelnemer", speelformat: STANDAARD_FORMAT, formats: {}, doorgang: STANDAARD_DOORGANG, status: "concept",
      };
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-2"><Link className="link" href="/dashboard">← Toernooien</Link></p>
      <h1 className="mb-1 text-2xl font-bold">{bron ? "Toernooi kopiëren" : "Nieuw toernooi"}</h1>
      {bron && <p className="mb-4 text-gedempt">Op basis van <b className="text-tekst">{bron.naam}</b>. Kies een nieuwe datum en pas aan wat nodig is.</p>}
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <ToernooiFormulier waarden={waarden} actie={toernooiAanmaken} knop="Toernooi aanmaken" gekopieerdVan={bron?.id} />
    </div>
  );
}
