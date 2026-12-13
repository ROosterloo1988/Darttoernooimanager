import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import {
  medewerkerUitnodigen, medewerkerVerwijderen, toernooiStatusZetten, toernooiVerwijderen, uitnodigingIntrekken,
} from "@/lib/acties/toernooien";
import { Meldingen } from "@/components/meldingen";
import { StatusPil } from "@/components/status-pil";
import { BevestigKnop } from "@/components/bevestig-knop";
import { KopieerKnop } from "@/components/kopieer-knop";
import { datumLang, tijdstipKort } from "@/lib/tijd";
import { doorgangTekst, euro, formatTekst, STANDAARD_DOORGANG, STANDAARD_FORMAT, type Toernooi, type ToernooiStatus } from "@/lib/toernooi";
import { siteUrl } from "@/lib/veilig";

export const metadata = { title: "Toernooi" };

const VOLGENDE: Record<ToernooiStatus, { naar: ToernooiStatus; label: string } | null> = {
  concept: { naar: "inschrijving", label: "Inschrijving openen" },
  inschrijving: { naar: "bezig", label: "Toernooi starten" },
  bezig: { naar: "afgerond", label: "Toernooi afronden" },
  afgerond: null,
};
const VORIGE: Record<ToernooiStatus, { naar: ToernooiStatus; label: string } | null> = {
  concept: null,
  inschrijving: { naar: "concept", label: "Terug naar concept" },
  bezig: { naar: "inschrijving", label: "Terug naar inschrijving" },
  afgerond: { naar: "bezig", label: "Afronden ongedaan maken" },
};

function Regel({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-rand py-2 last:border-0 sm:flex-row sm:gap-4">
      <dt className="shrink-0 text-gedempt sm:w-40">{k}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

export default async function ToernooiPagina({ params, searchParams }: PageProps<"/toernooien/[id]">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const { data: t } = await supabase.from("toernooien").select("*").eq("id", id).maybeSingle<Toernooi>();
  if (!t) notFound();
  const eigenaar = t.eigenaar_id === p.id;
  const f = { ...STANDAARD_FORMAT, ...t.speelformat }, d = { ...STANDAARD_DOORGANG, ...t.doorgang };

  let medewerkers: { profiel_id: string; toegevoegd_op: string; profielen: { naam: string; email: string } | null }[] = [];
  let uitnodigingen: { id: string; email: string; token: string; verloopt_op: string }[] = [];
  if (eigenaar) {
    const [m, u] = await Promise.all([
      supabase.from("toernooi_medewerkers").select("profiel_id, toegevoegd_op, profielen(naam, email)").eq("toernooi_id", id),
      supabase.from("uitnodigingen").select("id, email, token, verloopt_op").eq("toernooi_id", id).is("geaccepteerd_op", null).order("aangemaakt_op"),
    ]);
    medewerkers = (m.data ?? []) as unknown as typeof medewerkers;
    uitnodigingen = u.data ?? [];
  }
  const volgende = VOLGENDE[t.status], vorige = VORIGE[t.status];

  return (
    <>
      <p className="mb-2"><Link className="link" href="/dashboard">← Toernooien</Link></p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold md:text-3xl">{t.naam}</h1>
        <StatusPil status={t.status} />
        {!eigenaar && <span className="pil bg-[#3a2d10] text-[#ffd58a]">Je bent medewerker</span>}
      </div>
      <Meldingen fout={sp.fout} ok={sp.ok} />

      {eigenaar && (
        <div className="mb-5 flex flex-wrap gap-2">
          {volgende && (
            <form action={toernooiStatusZetten.bind(null, id, volgende.naar)}>
              <button className="knop-primair">{volgende.label}</button>
            </form>
          )}
          <Link className="knop" href={`/toernooien/${id}/bewerken`}>Bewerken</Link>
          <Link className="knop" href={`/toernooien/nieuw?kopie=${id}`}>Kopiëren als nieuw toernooi</Link>
          {t.status === "afgerond" && <Link className="knop" href={`/historie/${id}`}>Resultaten bekijken</Link>}
          {vorige && (
            <form action={toernooiStatusZetten.bind(null, id, vorige.naar)}>
              <button className="knop">{vorige.label}</button>
            </form>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="kaart min-w-0">
          <h2 className="mb-2 text-lg font-bold">Gegevens</h2>
          <dl>
            <Regel k="Datum"><span className="first-letter:uppercase">{datumLang(t.datum)}{t.starttijd ? `, aanvang ${t.starttijd.slice(0, 5)} uur` : ""}</span></Regel>
            <Regel k="Locatie">{t.locatie || "—"}</Regel>
            <Regel k="Dartborden">{t.borden}</Regel>
            <Regel k="Maximaal deelnemers">{t.max_deelnemers ?? "Geen maximum"}</Regel>
            <Regel k="Inschrijfgeld">{t.inschrijfgeld_centen ? euro(t.inschrijfgeld_centen) : "Gratis"}</Regel>
            <Regel k="Voorinschrijving sluit">{t.inschrijving_sluit_op ? tijdstipKort(t.inschrijving_sluit_op) : "—"}</Regel>
            <Regel k="Speelformat">{formatTekst(f)}</Regel>
            <Regel k="Doorgang">
              {doorgangTekst(d)}
              {(d.derde_plaats_wr || d.derde_plaats_vr) && (
                <span className="block text-gedempt">Wedstrijd om 3e/4e plaats: {[d.derde_plaats_wr && "Winnaarsronde", d.derde_plaats_vr && "Verliezersronde"].filter(Boolean).join(" en ")}</span>
              )}
            </Regel>
          </dl>
        </section>

        {eigenaar ? (
          <section className="kaart min-w-0 space-y-4">
            <div>
              <h2 className="text-lg font-bold">Medewerkers</h2>
              <p className="text-sm text-gedempt">Medewerkers mogen dit toernooi bedienen (inschrijvingen accorderen, uitslagen aantikken), maar niets verwijderen.</p>
            </div>
            {medewerkers.length === 0 ? (
              <p className="text-gedempt">Nog geen medewerkers.</p>
            ) : (
              <ul className="space-y-2">
                {medewerkers.map((m) => (
                  <li key={m.profiel_id} className="flex flex-wrap items-center gap-2 rounded-xl bg-vlak2 px-3 py-2">
                    <div className="flex-1">
                      <div className="font-semibold">{m.profielen?.naam || m.profielen?.email}</div>
                      <div className="text-sm text-gedempt">{m.profielen?.email}</div>
                    </div>
                    <form action={medewerkerVerwijderen.bind(null, id, m.profiel_id)}>
                      <BevestigKnop vraag={`${m.profielen?.naam || "Deze medewerker"} verwijderen bij dit toernooi?`} className="knop-klein">Verwijderen</BevestigKnop>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            {uitnodigingen.length > 0 && (
              <div>
                <h3 className="mb-2 font-semibold">Openstaande uitnodigingen</h3>
                <ul className="space-y-2">
                  {uitnodigingen.map((u) => (
                    <li key={u.id} className="min-w-0 rounded-xl bg-vlak2 px-3 py-2">
                      <div className="font-semibold">{u.email}</div>
                      <div className="text-sm text-gedempt">Geldig tot {tijdstipKort(u.verloopt_op)}</div>
                      <code className="my-2 block truncate rounded bg-[#0b1117] px-2 py-1 text-xs text-gedempt" data-uitnodiging>{`${siteUrl()}/uitnodiging/${u.token}`}</code>
                      <div className="flex flex-wrap gap-2">
                        <KopieerKnop tekst={`${siteUrl()}/uitnodiging/${u.token}`} label="Link kopiëren" />
                        <form action={uitnodigingIntrekken.bind(null, id, u.id)}>
                          <button className="knop-klein">Intrekken</button>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <form action={medewerkerUitnodigen.bind(null, id)} className="space-y-2">
              <label className="label" htmlFor="email">Medewerker uitnodigen (e-mailadres)</label>
              <div className="flex gap-2">
                <input className="invoer" id="email" name="email" type="email" required placeholder="naam@voorbeeld.nl" />
                <button className="knop-primair shrink-0">Uitnodigen</button>
              </div>
              <p className="text-sm text-gedempt">Je krijgt een link om door te sturen. De medewerker logt in (of maakt een account) met dit e-mailadres.</p>
            </form>
          </section>
        ) : (
          <section className="kaart">
            <h2 className="mb-2 text-lg font-bold">Medewerker</h2>
            <p className="text-gedempt">Je bent als medewerker aan dit toernooi gekoppeld. Je kunt het toernooi bedienen zodra de inschrijving en het toernooiverloop beschikbaar zijn.</p>
          </section>
        )}
      </div>

      {eigenaar && (
        <section className="kaart mt-8 border-[#5a2326]">
          <h2 className="mb-1 text-lg font-bold">Toernooi verwijderen</h2>
          <p className="mb-3 text-gedempt">Verwijdert het toernooi met alle inschrijvingen, uitslagen en resultaten. Dit kan niet ongedaan gemaakt worden.</p>
          <form action={toernooiVerwijderen.bind(null, id)}>
            <BevestigKnop vraag={`Weet je zeker dat je "${t.naam}" definitief wilt verwijderen? Dit kan niet ongedaan gemaakt worden.`}>Definitief verwijderen</BevestigKnop>
          </form>
        </section>
      )}
    </>
  );
}
