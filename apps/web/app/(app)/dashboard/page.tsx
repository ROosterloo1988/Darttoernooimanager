import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { categorie, type Toernooi } from "@/lib/toernooi";
import { ToernooiKaart } from "@/components/toernooi-kaart";
import { Meldingen } from "@/components/meldingen";

export const metadata = { title: "Toernooien" };

/** Begroeting naar het uur (Nederlandse tijd). */
function groet(): string {
  const u = Number(new Intl.DateTimeFormat("nl-NL", { hour: "numeric", hour12: false, timeZone: "Europe/Amsterdam" }).format(new Date()));
  return u < 6 ? "Goedenacht" : u < 12 ? "Goedemorgen" : u < 18 ? "Goedemiddag" : "Goedenavond";
}

function Sectie({ titel, lijst, leeg, mijnId, meer }: { titel: string; lijst: Toernooi[]; leeg: string; mijnId: string; meer?: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xl font-bold">
        {titel} <span className="font-semibold text-gedempt">({lijst.length})</span>
      </h2>
      {lijst.length === 0 ? (
        <p className="text-gedempt">{leeg}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {lijst.map((t) => <ToernooiKaart key={t.id} t={t} medewerker={t.eigenaar_id !== mijnId} />)}
        </div>
      )}
      {meer}
    </section>
  );
}

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const p = await vereisProfiel();
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const { data } = await supabase.from("toernooien").select("*").order("datum", { ascending: true }).returns<Toernooi[]>();
  // een beheerder ziet via RLS alle toernooien; op het dashboard alleen de eigen en die waar hij medewerker is
  const { data: mw } = await supabase.from("toernooi_medewerkers").select("toernooi_id").eq("profiel_id", p.id);
  const mwIds = new Set((mw ?? []).map((m) => m.toernooi_id));
  const alle = (data ?? []).filter((t) => t.eigenaar_id === p.id || mwIds.has(t.id));
  const lopend = alle.filter((t) => categorie(t) === "lopend");
  const komend = alle.filter((t) => categorie(t) === "komend");
  const afgelopen = alle.filter((t) => categorie(t) === "afgelopen").reverse();

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">{groet()}{p.naam ? `, ${p.naam.split(" ")[0]}` : ""}</p>
          <h1 className="paginakop">Toernooien</h1>
          <p className="mt-1 text-gedempt">{lopend.length ? `${lopend.length} bezig` : "Niets bezig"} · {komend.length} gepland · {afgelopen.length} gespeeld</p>
        </div>
        <div className="flex-1" />
        <Link href="/draaiboek" className="knop" data-draaiboek-link>Draaiboek</Link>
        <Link href="/toernooien/oefenen" className="knop" data-oefen-link>Oefentoernooi</Link>
        <Link href="/toernooien/nieuw" className="knop-primair">+ Nieuw toernooi</Link>
      </div>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      {alle.length === 0 && (
        <div className="kaart mb-8">
          <h2 className="text-lg font-bold">Welkom{p.naam ? `, ${p.naam}` : ""}!</h2>
          <p className="text-gedempt">Je hebt nog geen toernooien. Maak je eerste toernooi aan, of open de uitnodigingslink die je van een organisator hebt gekregen.</p>
        </div>
      )}
      <Sectie titel="Lopend" lijst={lopend} leeg="Er is nu geen toernooi bezig." mijnId={p.id} />
      <Sectie titel="Komend" lijst={komend} leeg="Geen komende toernooien." mijnId={p.id} />
      <Sectie
        titel="Afgelopen"
        lijst={afgelopen.slice(0, 6)}
        leeg="Nog geen afgelopen toernooien."
        mijnId={p.id}
        meer={afgelopen.length > 0 && <p className="mt-3"><Link className="link" href="/historie">Alle afgelopen toernooien in de historie →</Link></p>}
      />
    </>
  );
}
