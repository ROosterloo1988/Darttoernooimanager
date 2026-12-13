import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { Meldingen } from "@/components/meldingen";
import { resultaatScore, resultaatTekst, type Resultaat } from "@/lib/historie";

export const metadata = { title: "Spelers" };

type Persoon = { id: string; naam: string; verwijderd_op: string | null; toernooi_resultaten: Resultaat[] };

export default async function Spelers({ searchParams }: PageProps<"/spelers">) {
  const p = await vereisProfiel();
  const sp = await searchParams;
  const zoek = typeof sp.zoek === "string" ? sp.zoek.trim() : "";
  const supabase = await maakServerClient();
  let q = supabase.from("personen").select("id, naam, verwijderd_op, toernooi_resultaten(*)").eq("eigenaar_id", p.id).is("verwijderd_op", null);
  if (zoek) q = q.ilike("naam", `%${zoek.replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const { data } = await q.order("naam").returns<Persoon[]>();
  const lijst = (data ?? [])
    .map((s) => {
      const r = s.toernooi_resultaten;
      const beste = [...r].sort((a, b) => resultaatScore(a) - resultaatScore(b))[0];
      return {
        ...s,
        deelnames: r.length,
        wr: r.filter((x) => x.ronde === "WR" && x.eindplaats === 1).length,
        vr: r.filter((x) => x.ronde === "VR" && x.eindplaats === 1).length,
        beste: beste ? resultaatTekst(beste) : "—",
      };
    })
    .sort((a, b) => b.deelnames - a.deelnames || b.wr - a.wr || a.naam.localeCompare(b.naam, "nl"));

  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Spelers</h1>
      <p className="mb-4 text-gedempt">Spelers die vaker meedoen, op naam, met hun resultaten over alle toernooien. Alleen de naam wordt hier bewaard.</p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <form className="mb-4 flex gap-2" role="search">
        <input className="invoer max-w-md" name="zoek" defaultValue={zoek} placeholder="Zoek op naam…" aria-label="Zoek op naam" />
        <button className="knop">Zoeken</button>
        {zoek && <Link className="knop" href="/spelers">Wissen</Link>}
      </form>
      {lijst.length === 0 ? (
        <p className="text-gedempt">{zoek ? "Geen spelers gevonden." : "Nog geen spelers. Spelers verschijnen hier zodra ze aan een toernooi hebben meegedaan."}</p>
      ) : (
        <div className="kaart overflow-x-auto p-0 md:p-0">
          <table className="w-full min-w-[560px] text-left">
            <thead className="text-sm text-gedempt">
              <tr className="border-b border-rand">
                <th className="px-4 py-3">Naam</th>
                <th className="px-4 py-3 text-right">Toernooien</th>
                <th className="px-4 py-3 text-right">Gewonnen WR</th>
                <th className="px-4 py-3 text-right">Gewonnen VR</th>
                <th className="px-4 py-3">Beste resultaat</th>
              </tr>
            </thead>
            <tbody>
              {lijst.map((s) => (
                <tr key={s.id} className="border-b border-rand last:border-0 hover:bg-vlak2">
                  <td className="px-4 py-0"><Link className="flex min-h-12 items-center font-semibold" href={`/spelers/${s.id}`}>{s.naam}</Link></td>
                  <td className="px-4 text-right">{s.deelnames}</td>
                  <td className="px-4 text-right">{s.wr || ""}</td>
                  <td className="px-4 text-right">{s.vr || ""}</td>
                  <td className="px-4">{s.beste}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
