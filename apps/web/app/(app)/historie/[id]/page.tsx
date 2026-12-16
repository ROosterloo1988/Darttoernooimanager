import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { datumLang } from "@/lib/tijd";
import { perDeelnemer, RONDE_NAAM, type Resultaat } from "@/lib/historie";
import type { Toernooi } from "@/lib/toernooi";
import { isGeldigeStand, normaliseer } from "@dart/logica";
import { HistorieSchema } from "@/components/wedstrijdtafel/historie-schema";

export const metadata = { title: "Toernooiresultaten" };

type Rij = Resultaat & { personen: { id: string; naam: string } | null };
type Deel = ReturnType<typeof perDeelnemer<Rij>>[number];

/** Naam van een deelnemer met link(s) naar de speler(s). Bij koppels de koppelnaam met beide spelers. */
function Naam({ d, className = "" }: { d: Deel; className?: string }) {
  if (d.spelers.length === 1) return <Link className={`hover:underline ${className}`} href={`/spelers/${d.spelers[0].id}`}>{d.label}</Link>;
  const namenTekst = d.spelers.map((s) => s.naam).join(" & ");
  const links = d.spelers.map((s, i) => <span key={s.id}>{i ? " & " : ""}<Link className="hover:underline" href={`/spelers/${s.id}`}>{s.naam}</Link></span>);
  return d.label === namenTekst ? <span className={className}>{links}</span>
    : <span className={className}>{d.label} <span className="text-sm font-normal text-gedempt">({links})</span></span>;
}

export default async function HistorieToernooi({ params }: PageProps<"/historie/[id]">) {
  await vereisProfiel();
  const { id } = await params;
  const supabase = await maakServerClient();
  const { data: t } = await supabase.from("toernooien").select("*").eq("id", id).maybeSingle<Toernooi>();
  if (!t) notFound();
  const { data } = await supabase.from("toernooi_resultaten").select("*, personen(id, naam)").eq("toernooi_id", id);
  const rijen = perDeelnemer((data ?? []) as unknown as Rij[]);
  const { data: standRij } = await supabase.from("toernooi_stand").select("stand").eq("toernooi_id", id).maybeSingle();
  const stand = standRij && isGeldigeStand(standRij.stand) ? normaliseer(standRij.stand) : null;

  const poules = new Map<string, Deel[]>();
  for (const r of rijen) if (r.poule) poules.set(r.poule, [...(poules.get(r.poule) ?? []), r]);
  const pouleLijst = [...poules.entries()].sort(([a], [b]) => a.localeCompare(b, "nl", { numeric: true }));
  const ronde = (k: "WR" | "VR") => rijen.filter((r) => r.ronde === k).sort((a, b) => (a.eindplaats ?? 99) - (b.eindplaats ?? 99) || a.label.localeCompare(b.label));
  const kleur = (r: Deel) => (r.ronde === "WR" ? "text-accent" : r.ronde === "VR" ? "text-info" : "text-gedempt");

  return (
    <>
      <p className="mb-2"><Link className="link" href="/historie">← Historie</Link></p>
      <h1 className="text-2xl font-bold md:text-3xl">{t.naam}</h1>
      <p className="mb-5 text-gedempt first-letter:uppercase">{datumLang(t.datum)}{t.locatie ? ` · ${t.locatie}` : ""} · {rijen.length} {t.type === "koppels" ? "koppels" : "deelnemers"}</p>

      {rijen.length === 0 && <p className="kaart text-gedempt">Voor dit toernooi zijn (nog) geen resultaten vastgelegd.</p>}

      {(["WR", "VR"] as const).map((k) => {
        const lijst = ronde(k);
        if (!lijst.length) return null;
        const winnaar = lijst.find((r) => r.eindplaats === 1);
        return (
          <section key={k} className="kaart mb-5">
            <h2 className="mb-3 text-xl font-bold">{RONDE_NAAM[k]}</h2>
            {winnaar && (
              <p className="mb-3 rounded-xl bg-[#2a2410] px-4 py-3 text-xl">🏆 Winnaar: <b><Naam d={winnaar} /></b></p>
            )}
            <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {lijst.map((r) => (
                <li key={r.persoon_id} className="flex justify-between gap-3 border-b border-rand py-1.5">
                  <Naam d={r} className="font-semibold" />
                  <span className="text-gedempt">{r.eindplaats === 1 ? "Winnaar" : r.bereikt}</span>
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      {stand?.ko && (
        <details className="mb-5" open>
          <summary className="mb-3 min-h-12 cursor-pointer py-2 text-xl font-bold">Knock-outschema</summary>
          <HistorieSchema stand={stand} />
        </details>
      )}

      {pouleLijst.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">Poules</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pouleLijst.map(([naam, lijst]) => (
              <div key={naam} className="kaart">
                <h3 className="mb-2 font-bold">Poule {naam}{lijst[0]?.poule_bord ? <span className="text-gedempt"> · bord {lijst[0].poule_bord}</span> : null}</h3>
                <ol>
                  {lijst.sort((a, b) => (a.poule_plek ?? 99) - (b.poule_plek ?? 99)).map((r) => (
                    <li key={r.persoon_id} className="flex gap-3 py-1">
                      <span className="w-8 text-gedempt">{r.poule_plek ?? "–"}.</span>
                      <Naam d={r} className="flex-1" />
                      <span className={`text-sm font-semibold ${kleur(r)}`}>{r.ronde ?? "uit"}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
