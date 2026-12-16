import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { categorie, type Toernooi } from "@/lib/toernooi";
import { datumLang } from "@/lib/tijd";

export const metadata = { title: "Historie" };

export default async function Historie() {
  const p = await vereisProfiel();
  const supabase = await maakServerClient();
  const { data } = await supabase.from("toernooien").select("*").order("datum", { ascending: false }).returns<Toernooi[]>();
  const { data: mw } = await supabase.from("toernooi_medewerkers").select("toernooi_id").eq("profiel_id", p.id);
  const mwIds = new Set((mw ?? []).map((m) => m.toernooi_id));
  // oefentoernooien (generale repetitie) horen niet in de historie
  const lijst = (data ?? []).filter((t) => (t.eigenaar_id === p.id || mwIds.has(t.id)) && categorie(t) === "afgelopen" && !t.oefen);
  const ids = lijst.map((t) => t.id);
  const { data: winnaars } = ids.length
    ? await supabase.from("toernooi_resultaten").select("toernooi_id, ronde, team_naam, personen(naam)").in("toernooi_id", ids).eq("eindplaats", 1)
    : { data: [] };
  const w = new Map<string, { WR?: string; VR?: string }>();
  for (const r of (winnaars ?? []) as unknown as { toernooi_id: string; ronde: "WR" | "VR"; team_naam: string | null; personen: { naam: string } | null }[]) {
    const e = w.get(r.toernooi_id) ?? {};
    e[r.ronde] = r.team_naam ?? r.personen?.naam;
    w.set(r.toernooi_id, e);
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Historie</h1>
        <div className="flex-1" />
        <Link className="knop" href="/spelers">Spelersoverzicht</Link>
      </div>
      {lijst.length === 0 ? (
        <p className="text-gedempt">Nog geen afgelopen toernooien.</p>
      ) : (
        <ul className="space-y-3">
          {lijst.map((t) => {
            const win = w.get(t.id);
            return (
              <li key={t.id}>
                <Link href={`/historie/${t.id}`} className="kaart flex flex-wrap items-center gap-x-6 gap-y-2 transition hover:border-gedempt">
                  <div className="min-w-56 flex-1">
                    <div className="text-lg font-bold">{t.naam}</div>
                    <div className="text-gedempt first-letter:uppercase">{datumLang(t.datum)}{t.locatie ? ` · ${t.locatie}` : ""}</div>
                  </div>
                  {win ? (
                    <div className="text-right">
                      {win.WR && <div>🏆 <span className="text-gedempt">WR:</span> <b>{win.WR}</b></div>}
                      {win.VR && <div>🥈 <span className="text-gedempt">VR:</span> <b>{win.VR}</b></div>}
                    </div>
                  ) : (
                    <span className="text-gedempt">{t.status === "afgerond" ? "Geen resultaten vastgelegd" : "Niet afgerond"}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
