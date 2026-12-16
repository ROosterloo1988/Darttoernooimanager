import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { haalToernooi } from "@/lib/toernooi-data";
import { Meldingen } from "@/components/meldingen";
import { BevestigKnop } from "@/components/bevestig-knop";
import { SnelKnoppen, StatusKnoppen } from "@/components/inschrijving-acties";
import { inschrijvingBewerken, inschrijvingVerwijderen, koppelBewerken, spelerToevoegen, spelerVervangen } from "@/lib/acties/inschrijvingen";
import { actieveLeden, FILTERS, filter, INSCHRIJVING_VELDEN, METHODES, naamVan, sorteer, tellingen, weergave, WEERGAVE, type Filter, type Inschrijving } from "@/lib/inschrijving";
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
  const koppels = t.type === "koppels";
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
        <summary className="flex min-h-12 cursor-pointer items-center text-lg font-bold">{koppels ? "+ Koppel toevoegen" : "+ Speler toevoegen"}</summary>
        <form action={spelerToevoegen.bind(null, id)} className="mt-3 grid gap-3 md:grid-cols-2">
          {koppels ? (
            <>
              <div>
                <label className="label" htmlFor="naam1">Speler 1</label>
                <input className="invoer" id="naam1" name="naam1" required maxLength={80} />
              </div>
              <div>
                <label className="label" htmlFor="naam2">Speler 2</label>
                <input className="invoer" id="naam2" name="naam2" required maxLength={80} />
              </div>
              <div className="md:col-span-2">
                <label className="label" htmlFor="team">Teamnaam (optioneel)</label>
                <input className="invoer" id="team" name="team" maxLength={60} placeholder="Leeg: de namen, bijv. Jan & Piet" />
              </div>
            </>
          ) : (
            <div>
              <label className="label" htmlFor="naam">Naam</label>
              <input className="invoer" id="naam" name="naam" required maxLength={80} />
            </div>
          )}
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
          <p className="text-sm text-gedempt md:col-span-2">Is het toernooi vol, dan {koppels ? "komt het koppel" : "komt de speler"} op de wachtlijst. Ter plekke toevoegen (direct aanwezig, ook boven het maximum) doe je via Inchecken.</p>
        </form>
      </details>

      {lijst.length === 0 ? (
        <p className="text-gedempt">{alle.length ? "Geen inschrijvingen met dit filter." : `Nog geen inschrijvingen. Deel de inschrijflink of voeg ${koppels ? "koppels" : "spelers"} toe.`}</p>
      ) : (
        <ul className="space-y-2" data-lijst>
          {lijst.map((i) => {
            const w = weergave(i);
            const naam = naamVan(i), leden = actieveLeden(i), vervangen = (i.inschrijving_leden ?? []).filter((l) => l.actief_tot);
            return (
              <li key={i.id} className="kaart flex flex-wrap items-center gap-x-4 gap-y-3 py-3" data-inschrijving={naam}>
                <div className="min-w-56 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold">{naam}</span>
                    <span className={`pil ${WEERGAVE[w].kleur}`}>{WEERGAVE[w].label}{i.status === "wachtlijst" ? ` #${i.wachtlijst_positie}` : ""}</span>
                  </div>
                  {leden.length > 0 && (
                    <div className="text-sm" data-leden>
                      {leden.map((l) => `${l.personen?.naam}${l.aanwezig_op ? " ✓" : ""}`).join(" & ")}
                      {vervangen.length > 0 && <span className="text-gedempt"> · vervangen: {vervangen.map((l) => l.personen?.naam).join(", ")}</span>}
                    </div>
                  )}
                  <div className="text-sm text-gedempt">
                    {[i.email, i.telefoon].filter(Boolean).join(" · ") || "Geen contactgegevens"} · {BRON[i.bron]} {tijdstipKort(i.aangemeld_op)}
                  </div>
                </div>
                <SnelKnoppen toernooiId={id} id={i.id} status={i.status} betaald={!!i.betaald_op} methode={methode.get(i.id) ?? null} aanwezig={!!i.aanwezig_op}
                  leden={leden.length ? leden.map((l) => ({ id: l.id, naam: l.personen?.naam ?? "?", aanwezig: !!l.aanwezig_op })) : undefined} />
                <details className="w-full">
                  <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm text-info">Meer…</summary>
                  <div className="mt-2 grid gap-4 rounded-xl bg-vlak2 p-3 md:grid-cols-[2fr_1fr]">
                    {leden.length ? (
                      <div className="space-y-3">
                        <form action={koppelBewerken.bind(null, id, i.id)} className="grid gap-2 sm:grid-cols-3" data-koppel-bewerken>
                          <input className="invoer" name="naam1" defaultValue={leden[0]?.personen?.naam} required aria-label="Speler 1" />
                          <input className="invoer" name="naam2" defaultValue={leden[1]?.personen?.naam} required aria-label="Speler 2" />
                          <input className="invoer" name="team" defaultValue={i.team_naam ?? ""} placeholder="Teamnaam (optioneel)" aria-label="Teamnaam" />
                          <input className="invoer" name="email" type="email" defaultValue={i.email ?? ""} placeholder="E-mail" aria-label="E-mail" />
                          <input className="invoer" name="telefoon" type="tel" defaultValue={i.telefoon ?? ""} placeholder="Telefoon" aria-label="Telefoon" />
                          <div><button className="knop-klein">Gegevens opslaan</button></div>
                        </form>
                        <form action={spelerVervangen.bind(null, id, i.id)} className="grid gap-2 sm:grid-cols-3" data-speler-vervangen>
                          <select className="invoer" name="positie" aria-label="Welke speler vervang je?" defaultValue="">
                            <option value="" disabled>Speler vervangen…</option>
                            {leden.map((l) => <option key={l.id} value={l.positie}>{l.personen?.naam}</option>)}
                          </select>
                          <input className="invoer" name="naam" maxLength={80} placeholder="Naam invaller" aria-label="Naam invaller" />
                          <div><button className="knop-klein">Vervangen</button></div>
                          <p className="text-xs text-gedempt sm:col-span-3">Vóór én tijdens het toernooi. Vastgelegd blijft wie tot wanneer meespeelde; de historie telt voor beide spelers.</p>
                        </form>
                      </div>
                    ) : (
                      <form action={inschrijvingBewerken.bind(null, id, i.id)} className="grid gap-2 sm:grid-cols-3">
                        <input className="invoer" name="naam" defaultValue={i.personen?.naam} required aria-label="Naam" />
                        <input className="invoer" name="email" type="email" defaultValue={i.email ?? ""} placeholder="E-mail" aria-label="E-mail" />
                        <input className="invoer" name="telefoon" type="tel" defaultValue={i.telefoon ?? ""} placeholder="Telefoon" aria-label="Telefoon" />
                        <div><button className="knop-klein">Gegevens opslaan</button></div>
                      </form>
                    )}
                    <div className="space-y-2">
                      <StatusKnoppen toernooiId={id} id={i.id} status={i.status} />
                      {eigenaar && (
                        <form action={inschrijvingVerwijderen.bind(null, id, i.id)}>
                          <BevestigKnop vraag={`Inschrijving van ${naam} definitief verwijderen?`} className="knop-klein text-[#ff8b8e]">Verwijderen</BevestigKnop>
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
