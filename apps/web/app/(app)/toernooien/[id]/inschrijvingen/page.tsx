import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { haalToernooi } from "@/lib/toernooi-data";
import { Meldingen } from "@/components/meldingen";
import { BevestigKnop } from "@/components/bevestig-knop";
import { SnelKnoppen, StatusKnoppen } from "@/components/inschrijving-acties";
import { inschrijvingBewerken, inschrijvingVerwijderen, spelerToevoegen } from "@/lib/acties/inschrijvingen";
import { FILTERS, filter, INSCHRIJVING_VELDEN, METHODES, sorteer, tellingen, weergave, WEERGAVE, type Filter, type Inschrijving } from "@/lib/inschrijving";
import { tijdstipKort } from "@/lib/tijd";

export const metadata = { title: "Inschrijvingen" };

const BRON = { online: "online", organisator: "door organisatie", ter_plekke: "ter plekke", import: "import" } as const;

export default async function Inschrijvingen({ params, searchParams }: PageProps<"/toernooien/[id]/inschrijvingen">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const sp = await searchParams;
  const t = await haalToernooi(id);
  if (!t) notFound();
  const eigenaar = t.eigenaar_id === p.id;
  const f = (typeof sp.filter === "string" && sp.filter in FILTERS ? sp.filter : "alle") as Filter;
  const zoek = typeof sp.zoek === "string" ? sp.zoek : "";
  const supabase = await maakServerClient();
  const [{ data }, { data: bet }] = await Promise.all([
    supabase.from("inschrijvingen").select(INSCHRIJVING_VELDEN).eq("toernooi_id", id).returns<Inschrijving[]>(),
    supabase.from("betalingen").select("inschrijving_id, methode, inschrijvingen!inner(toernooi_id)").eq("inschrijvingen.toernooi_id", id).eq("status", "betaald").order("aangemaakt_op"),
  ]);
  const alle = data ?? [];
  const methode = new Map((bet ?? []).map((b) => [b.inschrijving_id, b.methode as string]));
  const tel = tellingen(alle);
  const lijst = sorteer(filter(alle, f, zoek));
  const aantal: Record<Filter, number> = {
    alle: alle.length, aangemeld: tel.aangemeld, betaald: tel.betaald, niet_betaald: tel.nietBetaald, aanwezig: tel.aanwezig,
    niet_aanwezig: tel.nietAanwezig, wachtlijst: tel.wachtlijst, afgemeld: tel.afgemeld,
  };
  const href = (nf: Filter) => `?${new URLSearchParams({ ...(nf !== "alle" ? { filter: nf } : {}), ...(zoek ? { zoek } : {}) })}`;

  return (
    <>
      <p className="mb-3 text-xl md:text-2xl" data-tellingen>
        <b>{tel.aangemeld}</b> aangemeld{t.max_deelnemers ? <span className="text-gedempt"> / {t.max_deelnemers}</span> : null}, <b>{tel.betaald}</b> betaald, <b>{tel.aanwezig}</b> aanwezig
        {tel.wachtlijst > 0 && <>, <b>{tel.wachtlijst}</b> wachtlijst</>}
      </p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <nav className="mb-3 flex flex-wrap gap-2" aria-label="Filter op status">
        {(Object.keys(FILTERS) as Filter[]).map((k) => (
          <Link key={k} href={href(k)} className={`knop-klein ${f === k ? "border-accent bg-[#0f2f1e]" : ""}`} aria-current={f === k ? "true" : undefined}>
            {FILTERS[k]} <span className="text-gedempt">{aantal[k]}</span>
          </Link>
        ))}
      </nav>
      <div className="mb-4 flex flex-wrap gap-2">
        <form className="flex flex-1 gap-2" role="search">
          {f !== "alle" && <input type="hidden" name="filter" value={f} />}
          <input className="invoer max-w-md" name="zoek" defaultValue={zoek} placeholder="Zoek op naam…" aria-label="Zoek op naam" />
          <button className="knop">Zoeken</button>
        </form>
        <a className="knop" href={`/toernooien/${id}/inschrijvingen/export`}>Exporteren (CSV)</a>
      </div>

      <details className="kaart mb-4" open={alle.length === 0}>
        <summary className="flex min-h-12 cursor-pointer items-center text-lg font-bold">+ Speler toevoegen</summary>
        <form action={spelerToevoegen.bind(null, id)} className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="naam">Naam</label>
            <input className="invoer" id="naam" name="naam" required maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="email">E-mailadres (optioneel)</label>
            <input className="invoer" id="email" name="email" type="email" />
          </div>
          <div>
            <label className="label" htmlFor="telefoon">Telefoon (optioneel)</label>
            <input className="invoer" id="telefoon" name="telefoon" type="tel" />
          </div>
          <div>
            <label className="label" htmlFor="methode">Betaald?</label>
            <select className="invoer" id="methode" name="methode" defaultValue="">
              <option value="">Nog niet betaald</option>
              {Object.entries(METHODES).map(([k, v]) => <option key={k} value={k}>Betaald: {v}</option>)}
            </select>
          </div>
          <label className="flex min-h-12 items-center gap-3">
            <input type="checkbox" name="mailen" className="size-5 accent-accent" /> Bevestigingsmail sturen (als er een e-mailadres is)
          </label>
          <div className="flex items-end"><button className="knop-primair">Toevoegen</button></div>
          <p className="text-sm text-gedempt md:col-span-2">Is het toernooi vol, dan komt de speler op de wachtlijst. Ter plekke toevoegen (direct aanwezig, ook boven het maximum) doe je via Inchecken.</p>
        </form>
      </details>

      {lijst.length === 0 ? (
        <p className="text-gedempt">{alle.length ? "Geen inschrijvingen met dit filter." : "Nog geen inschrijvingen. Deel de inschrijflink of voeg spelers toe."}</p>
      ) : (
        <ul className="space-y-2" data-lijst>
          {lijst.map((i) => {
            const w = weergave(i);
            return (
              <li key={i.id} className="kaart flex flex-wrap items-center gap-x-4 gap-y-3 py-3" data-inschrijving={i.personen?.naam}>
                <div className="min-w-56 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold">{i.personen?.naam}</span>
                    <span className={`pil ${WEERGAVE[w].kleur}`}>{WEERGAVE[w].label}{i.status === "wachtlijst" ? ` #${i.wachtlijst_positie}` : ""}</span>
                  </div>
                  <div className="text-sm text-gedempt">
                    {[i.email, i.telefoon].filter(Boolean).join(" · ") || "Geen contactgegevens"} · {BRON[i.bron]} {tijdstipKort(i.aangemeld_op)}
                  </div>
                </div>
                <SnelKnoppen toernooiId={id} id={i.id} status={i.status} betaald={!!i.betaald_op} methode={methode.get(i.id) ?? null} aanwezig={!!i.aanwezig_op} />
                <details className="w-full">
                  <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm text-info">Meer…</summary>
                  <div className="mt-2 grid gap-4 rounded-xl bg-vlak2 p-3 md:grid-cols-[2fr_1fr]">
                    <form action={inschrijvingBewerken.bind(null, id, i.id)} className="grid gap-2 sm:grid-cols-3">
                      <input className="invoer" name="naam" defaultValue={i.personen?.naam} required aria-label="Naam" />
                      <input className="invoer" name="email" type="email" defaultValue={i.email ?? ""} placeholder="E-mail" aria-label="E-mail" />
                      <input className="invoer" name="telefoon" type="tel" defaultValue={i.telefoon ?? ""} placeholder="Telefoon" aria-label="Telefoon" />
                      <div><button className="knop-klein">Gegevens opslaan</button></div>
                    </form>
                    <div className="space-y-2">
                      <StatusKnoppen toernooiId={id} id={i.id} status={i.status} />
                      {eigenaar && (
                        <form action={inschrijvingVerwijderen.bind(null, id, i.id)}>
                          <BevestigKnop vraag={`Inschrijving van ${i.personen?.naam} definitief verwijderen?`} className="knop-klein text-[#ff8b8e]">Verwijderen</BevestigKnop>
                        </form>
                      )}
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
