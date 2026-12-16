import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { spelerHernoemen, spelerVerwijderen } from "@/lib/acties/spelers";
import { Meldingen } from "@/components/meldingen";
import { BevestigKnop } from "@/components/bevestig-knop";
import { datumKort } from "@/lib/tijd";
import { resultaatTekst, type Resultaat } from "@/lib/historie";

export const metadata = { title: "Speler" };

type Rij = Resultaat & { toernooien: { id: string; naam: string; datum: string; type: string } | null };

export default async function Speler({ params, searchParams }: PageProps<"/spelers/[id]">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const { data: s } = await supabase.from("personen").select("id, naam, eigenaar_id, verwijderd_op").eq("id", id).maybeSingle();
  if (!s) notFound();
  const { data } = await supabase.from("toernooi_resultaten").select("*, toernooien(id, naam, datum, type)").eq("persoon_id", id);
  const alle = ((data ?? []) as unknown as Rij[]).sort((a, b) => (b.toernooien?.datum ?? "").localeCompare(a.toernooien?.datum ?? ""));
  const soort = sp.soort === "enkel" || sp.soort === "koppels" ? sp.soort : null;
  const rijen = soort ? alle.filter((r) => (r.toernooien?.type ?? "enkel") === soort) : alle;
  const metKoppels = alle.some((r) => r.inschrijving_id);
  // partner(s) bij koppeltoernooien
  const koppelIds = alle.map((r) => r.inschrijving_id).filter((x): x is string => !!x);
  const { data: partnerRijen } = koppelIds.length
    ? await supabase.from("toernooi_resultaten").select("inschrijving_id, persoon_id, personen(naam)").in("inschrijving_id", koppelIds).neq("persoon_id", id)
    : { data: [] };
  const partners = new Map<string, { id: string; naam: string }[]>();
  for (const r of (partnerRijen ?? []) as unknown as { inschrijving_id: string; persoon_id: string; personen: { naam: string } | null }[])
    partners.set(r.inschrijving_id, [...(partners.get(r.inschrijving_id) ?? []), { id: r.persoon_id, naam: r.personen?.naam ?? "?" }]);
  const eigen = s.eigenaar_id === p.id && !s.verwijderd_op;
  const wr = rijen.filter((r) => r.ronde === "WR" && r.eindplaats === 1).length;
  const vr = rijen.filter((r) => r.ronde === "VR" && r.eindplaats === 1).length;

  return (
    <>
      <p className="mb-2"><Link className="link" href="/spelers">← Spelers</Link></p>
      <h1 className="text-2xl font-bold md:text-3xl">{s.naam}</h1>
      <p className="mb-5 text-gedempt">
        {rijen.length} toernooi{rijen.length === 1 ? "" : "en"} · {wr}× winnaar Winnaarsronde · {vr}× winnaar Verliezersronde
      </p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      {metKoppels && (
        <nav className="mb-3 flex gap-2" aria-label="Filter op soort toernooi">
          {([[null, "Alle"], ["enkel", "Enkel"], ["koppels", "Koppels"]] as const).map(([k, l]) => (
            <Link key={l} href={k ? `?soort=${k}` : "?"} className={`knop-klein ${soort === k ? "border-accent bg-[#0f2f1e]" : ""}`} aria-current={soort === k ? "true" : undefined}>{l}</Link>
          ))}
        </nav>
      )}
      <section className="kaart mb-6 overflow-x-auto p-0 md:p-0">
        <table className="w-full min-w-[560px] text-left">
          <thead className="text-sm text-gedempt">
            <tr className="border-b border-rand">
              <th className="px-4 py-3">Datum</th>
              <th className="px-4 py-3">Toernooi</th>
              {metKoppels && <th className="px-4 py-3">Koppel</th>}
              <th className="px-4 py-3">Poule</th>
              <th className="px-4 py-3">Resultaat</th>
            </tr>
          </thead>
          <tbody>
            {rijen.map((r) => (
              <tr key={r.toernooi_id} className="border-b border-rand last:border-0">
                <td className="px-4 py-3 whitespace-nowrap">{r.toernooien ? datumKort(r.toernooien.datum) : ""}</td>
                <td className="px-4"><Link className="font-semibold hover:underline" href={`/historie/${r.toernooi_id}`}>{r.toernooien?.naam}</Link></td>
                {metKoppels && (
                  <td className="px-4 text-sm">
                    {r.inschrijving_id ? <>{(partners.get(r.inschrijving_id) ?? []).map((x, i) => <span key={x.id}>{i ? ", " : "met "}<Link className="hover:underline" href={`/spelers/${x.id}`}>{x.naam}</Link></span>)}{r.team_naam && !r.team_naam.includes("&") ? <span className="text-gedempt"> ({r.team_naam})</span> : null}</> : <span className="text-gedempt">enkel</span>}
                  </td>
                )}
                <td className="px-4">{r.poule ? `${r.poule} (${r.poule_plek ?? "–"}e)` : "—"}</td>
                <td className={`px-4 ${r.eindplaats === 1 ? "font-bold text-[#ffd58a]" : ""}`}>{r.eindplaats === 1 ? "🏆 " : ""}{resultaatTekst(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {eigen && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="kaart">
            <h2 className="mb-2 text-lg font-bold">Naam corrigeren</h2>
            <form action={spelerHernoemen.bind(null, id)} className="flex gap-2">
              <input className="invoer" name="naam" defaultValue={s.naam} required maxLength={80} aria-label="Naam" />
              <button className="knop shrink-0">Opslaan</button>
            </form>
          </section>
          <section className="kaart">
            <h2 className="mb-1 text-lg font-bold">Gegevens verwijderen (AVG)</h2>
            <p className="mb-3 text-gedempt">De naam wordt vervangen door &quot;Verwijderde speler&quot;. Uitslagen en schema&apos;s blijven anoniem bestaan.</p>
            <form action={spelerVerwijderen.bind(null, id)}>
              <BevestigKnop vraag={`Gegevens van ${s.naam} verwijderen? Dit kan niet ongedaan gemaakt worden.`}>Speler verwijderen</BevestigKnop>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
