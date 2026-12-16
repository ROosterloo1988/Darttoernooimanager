import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import {
  medewerkerUitnodigen, medewerkerVerwijderen, toernooiStatusZetten, toernooiVerwijderen, uitnodigingIntrekken,
} from "@/lib/acties/toernooien";
import { Meldingen } from "@/components/meldingen";
import { haalToernooi } from "@/lib/toernooi-data";
import { BevestigKnop } from "@/components/bevestig-knop";
import { KopieerKnop } from "@/components/kopieer-knop";
import { datumLang, tijdstipKort } from "@/lib/tijd";
import { doorgangTekst, euro, formatTekst, mobielTekst, STANDAARD_DOORGANG, STANDAARD_FORMAT, type ToernooiStatus, TYPE_LABEL, MODUS_LABEL, inschrijfgeldTekst } from "@/lib/toernooi";
import { inschrijfLink, schermLink, zonderProtocol } from "@/lib/links";
import { siteUrl } from "@/lib/veilig";
import { qrSponsorLogo, qrSvg } from "@/lib/qr";
import { QrMetLogo } from "@/components/qr-met-logo";
import { tellingen } from "@/lib/inschrijving";
import { contactgegevensWissen } from "@/lib/acties/inschrijvingen";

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
  const t = await haalToernooi(id);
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
  const inschrijfUrl = inschrijfLink(t), schermUrl = schermLink(t);
  const [qr, qrLogo, { data: ins }] = await Promise.all([
    qrSvg(inschrijfUrl, true),
    qrSponsorLogo(supabase, id),
    supabase.from("inschrijvingen").select("status, betaald_op, aanwezig_op, email, telefoon").eq("toernooi_id", id),
  ]);
  const tel = tellingen(ins ?? []);
  const metContact = (ins ?? []).filter((i) => i.email || i.telefoon).length;

  return (
    <>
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
              {t.status === "afgerond" ? (
                <BevestigKnop className="knop" vraag="Afronden ongedaan maken? De resultaten tellen dan niet meer mee in de historie en bij de spelers, tot je het toernooi opnieuw afrondt.">{vorige.label}</BevestigKnop>
              ) : <button className="knop">{vorige.label}</button>}
            </form>
          )}
        </div>
      )}

      {t.oefen && (
        <section className="kaart mb-5 border-[#2b4a75]" data-oefenuitleg>
          <h2 className="mb-1 text-lg font-bold">Dit is een oefentoernooi</h2>
          <p className="text-gedempt">
            Verzonnen spelers, al ingecheckt. Koppel de tablets bij <Link className="link" href={`/toernooien/${id}/borden`}>Borden</Link> en
            start aan de <Link className="link" href={`/toernooien/${id}/wedstrijdtafel`}>Wedstrijdtafel</Link>. Het komt niet in de historie.
            Klaar met oefenen? Verwijder het onderaan: de oefenspelers en de gekoppelde tablets gaan dan ook weg.
          </p>
          <p className="mt-2 flex flex-wrap gap-4">
            <Link className="link" href="/toernooien/oefenen">Stappen om te oefenen</Link>
            <Link className="link" href="/draaiboek">Draaiboek en controlelijst</Link>
          </p>
        </section>
      )}

      <section className="kaart mb-5" data-links>
        <h2 className="mb-3 text-lg font-bold">Links</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <p className="text-sm text-gedempt">Inschrijven (voor spelers)</p>
            <p className="mb-2 truncate font-mono text-lg font-semibold" data-korte-inschrijflink>{zonderProtocol(inschrijfUrl)}</p>
            <div className="flex flex-wrap gap-2">
              <KopieerKnop tekst={inschrijfUrl} label="Kopiëren" />
              <a className="knop-klein" href={inschrijfUrl} target="_blank" rel="noopener">Openen</a>
              <Link className="knop-klein" href={`/toernooien/${id}/poster`}>Poster</Link>
              {eigenaar && <Link className="knop-klein" href={`/toernooien/${id}/bewerken#korte_naam`}>Aanpassen</Link>}
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-sm text-gedempt">Publieksscherm (tv of beamer, geen login)</p>
            <p className="mb-2 truncate font-mono text-lg font-semibold" data-korte-schermlink>{zonderProtocol(schermUrl)}</p>
            <div className="flex flex-wrap gap-2">
              <KopieerKnop tekst={schermUrl} label="Kopiëren" />
              <a className="knop-klein" href={schermUrl} target="_blank" rel="noopener">Openen</a>
              <Link className="knop-klein" href={`/toernooien/${id}/scherm`}>Schermindeling</Link>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="kaart min-w-0">
          <h2 className="mb-2 text-lg font-bold">Gegevens</h2>
          <dl>
            <Regel k="Datum"><span className="first-letter:uppercase">{datumLang(t.datum)}{t.starttijd ? `, aanvang ${t.starttijd.slice(0, 5)} uur` : ""}</span></Regel>
            <Regel k="Locatie">{t.locatie || "—"}</Regel>
            <Regel k="Dartborden">{t.borden}</Regel>
            <Regel k="Maximaal deelnemers">{t.max_deelnemers ?? "Geen maximum"}</Regel>
            <Regel k="Soort"><span data-soort>{TYPE_LABEL[t.type]} · {MODUS_LABEL[t.modus]}</span></Regel>
            <Regel k="Inschrijfgeld">{t.inschrijfgeld_centen ? inschrijfgeldTekst(t) : "Gratis"}</Regel>
            <Regel k="Voorinschrijving sluit">{t.inschrijving_sluit_op ? tijdstipKort(t.inschrijving_sluit_op) : "—"}</Regel>
            <Regel k="Opmerking op de poster"><span className="whitespace-pre-line">{t.poster_opmerking || "—"}</span></Regel>
            <Regel k="Opgeven via telefoon">{t.opgeven_telefoon ? `${t.opgeven_naam}, ${mobielTekst(t.opgeven_telefoon)}` : "—"}</Regel>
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

      <section className="kaart mt-5 grid gap-5 md:grid-cols-[1fr_auto]">
        <div className="min-w-0 space-y-3">
          <h2 className="text-lg font-bold">Inschrijvingen</h2>
          <p className="text-xl">
            <b>{tel.aangemeld}</b> aangemeld{t.max_deelnemers ? ` (van ${t.max_deelnemers})` : ""}, <b>{tel.betaald}</b> betaald, <b>{tel.aanwezig}</b> aanwezig
            {tel.wachtlijst ? <>, <b>{tel.wachtlijst}</b> op de wachtlijst</> : null}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link className="knop-primair" href={`/toernooien/${id}/inschrijvingen`}>Inschrijvingen beheren</Link>
            <Link className="knop" href={`/toernooien/${id}/inchecken`}>Inchecken</Link>
          </div>
          <h3 className="pt-2 font-semibold">Openbare inschrijfpagina</h3>
          <p className="text-gedempt">
            {t.status === "inschrijving"
              ? "Spelers kunnen zich via deze link inschrijven" + (t.inschrijving_sluit_op ? ` tot ${tijdstipKort(t.inschrijving_sluit_op)}.` : ".")
              : t.status === "concept"
                ? "De pagina staat klaar, maar inschrijven kan pas als je de inschrijving opent."
                : "De voorinschrijving is gesloten. Ter plekke toevoegen kan via Inchecken."}
          </p>
          <code className="block truncate rounded bg-[#0b1117] px-2 py-1 text-sm text-gedempt" data-inschrijflink>{inschrijfUrl}</code>
          <div className="flex flex-wrap gap-2">
            <KopieerKnop tekst={inschrijfUrl} label="Link kopiëren" />
            <a className="knop-klein" href={inschrijfUrl} target="_blank" rel="noopener">Pagina openen</a>
            <Link className="knop-klein" href={`/toernooien/${id}/poster`}>Poster met QR-code afdrukken</Link>
          </div>
        </div>
        <QrMetLogo svg={qr} logo={qrLogo} label="QR-code naar de inschrijfpagina" className="w-40 justify-self-start rounded-xl bg-white p-2 md:w-48" />
      </section>

      {eigenaar && metContact > 0 && (t.status === "afgerond" || t.status === "bezig") && (
        <section className="kaart mt-5">
          <h2 className="mb-1 text-lg font-bold">Contactgegevens wissen (AVG)</h2>
          <p className="mb-3 text-gedempt">
            Na het toernooi zijn e-mailadressen en telefoonnummers niet meer nodig. Wis ze van alle {metContact} inschrijvingen; namen en uitslagen blijven bewaard.
          </p>
          <form action={contactgegevensWissen.bind(null, id)}>
            <BevestigKnop vraag="E-mailadressen en telefoonnummers van alle inschrijvingen wissen?" className="knop">Contactgegevens wissen</BevestigKnop>
          </form>
        </section>
      )}

      {eigenaar && (
        <section className="kaart mt-8 border-[#5a2326]">
          <h2 className="mb-1 text-lg font-bold">Toernooi verwijderen</h2>
          <p className="mb-3 text-gedempt">Verwijdert het toernooi met alle inschrijvingen, uitslagen en resultaten. Het telt daarna ook niet meer mee in de statistieken bij Spelers; spelers die alleen aan dit toernooi meededen verdwijnen helemaal. Dit kan niet ongedaan gemaakt worden.</p>
          <form action={toernooiVerwijderen.bind(null, id)}>
            <BevestigKnop vraag={`Weet je zeker dat je "${t.naam}" definitief wilt verwijderen? Dit kan niet ongedaan gemaakt worden.`}>Definitief verwijderen</BevestigKnop>
          </form>
        </section>
      )}
    </>
  );
}
