import { vereisBeheerder, type Profiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { blokkeren } from "@/lib/acties/account";
import { Meldingen } from "@/components/meldingen";
import { BevestigKnop } from "@/components/bevestig-knop";
import { tijdstipKort } from "@/lib/tijd";

export const metadata = { title: "Beheer" };

export default async function Beheer({ searchParams }: PageProps<"/beheer">) {
  const ik = await vereisBeheerder();
  const sp = await searchParams;
  const zoek = typeof sp.zoek === "string" ? sp.zoek.trim().toLowerCase() : "";
  const supabase = await maakServerClient();
  const [{ data: profielen }, { data: toernooien }, { data: mw }] = await Promise.all([
    supabase.from("profielen").select("*").order("aangemaakt_op", { ascending: false }).returns<Profiel[]>(),
    supabase.from("toernooien").select("eigenaar_id, status"),
    supabase.from("toernooi_medewerkers").select("profiel_id"),
  ]);
  const aantal = new Map<string, number>();
  for (const t of toernooien ?? []) aantal.set(t.eigenaar_id, (aantal.get(t.eigenaar_id) ?? 0) + 1);
  const mwAantal = new Map<string, number>();
  for (const m of mw ?? []) mwAantal.set(m.profiel_id, (mwAantal.get(m.profiel_id) ?? 0) + 1);
  const lijst = (profielen ?? []).filter((p) => !zoek || [p.email, p.naam, p.organisatie_naam].some((v) => v.toLowerCase().includes(zoek)));
  const geblokkeerd = (profielen ?? []).filter((p) => p.geblokkeerd_op).length;

  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Platformbeheer</h1>
      <p className="mb-4 text-gedempt">
        {profielen?.length ?? 0} accounts · {toernooien?.length ?? 0} toernooien · {geblokkeerd} geblokkeerd
      </p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <form className="mb-4 flex gap-2" role="search">
        <input className="invoer max-w-md" name="zoek" defaultValue={zoek} placeholder="Zoek op naam, organisatie of e-mail…" aria-label="Zoeken" />
        <button className="knop">Zoeken</button>
      </form>
      <div className="space-y-2">
        {lijst.map((p) => (
          <div key={p.id} className={`kaart flex flex-wrap items-center gap-x-6 gap-y-2 ${p.geblokkeerd_op ? "border-gevaar" : ""}`}>
            <div className="min-w-64 flex-1">
              <div className="font-bold">
                {p.organisatie_naam || p.naam || p.email}
                {p.rol === "beheerder" && <span className="pil ml-2 bg-[#13304f] text-[#9ccbff]">Beheerder</span>}
                {p.geblokkeerd_op && <span className="pil ml-2 bg-[#3a1416] text-[#ffb3b5]">Geblokkeerd</span>}
              </div>
              <div className="text-gedempt">{p.naam ? `${p.naam} · ` : ""}{p.email}</div>
              <div className="text-sm text-gedempt">
                Lid sinds {tijdstipKort(p.aangemaakt_op)} · {aantal.get(p.id) ?? 0} toernooien
                {mwAantal.get(p.id) ? ` · medewerker bij ${mwAantal.get(p.id)}` : ""}
              </div>
            </div>
            {p.id !== ik.id && (
              <form action={blokkeren.bind(null, p.id, !p.geblokkeerd_op)}>
                {p.geblokkeerd_op ? (
                  <button className="knop">Deblokkeren</button>
                ) : (
                  <BevestigKnop vraag={`${p.email} blokkeren? Het account kan dan niet meer inloggen en ziet geen gegevens meer.`}>Blokkeren</BevestigKnop>
                )}
              </form>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
