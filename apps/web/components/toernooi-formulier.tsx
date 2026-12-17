import { isoNaarLokaal } from "@/lib/tijd";
import { DOORGANG_GROOTTEN, FASEN, KO_RONDEN, MODUS_LABEL, mobielTekst, STARTSCORES, STATUS_LABEL, TYPE_LABEL, type ToernooiInvoer, type ToernooiModus, type ToernooiStatus, type ToernooiType } from "@/lib/toernooi";

function Getal({ naam, label, waarde, min, max, hint }: { naam: string; label: string; waarde: number | string; min: number; max: number; hint?: string }) {
  return (
    <div>
      <label className="label" htmlFor={naam}>{label}</label>
      <input className="invoer" id={naam} name={naam} type="number" inputMode="numeric" min={min} max={max} defaultValue={waarde} />
      {hint && <p className="mt-1 text-sm text-gedempt">{hint}</p>}
    </div>
  );
}

function BestOf({ naam, label, waarde }: { naam: string; label: string; waarde: number }) {
  return (
    <div>
      <label className="label" htmlFor={naam}>{label}</label>
      <select className="invoer" id={naam} name={naam} defaultValue={waarde}>
        {[1, 3, 5, 7, 9, 11, 13].map((n) => (
          <option key={n} value={n}>Best of {n} leg{n > 1 ? "s" : ""}</option>
        ))}
      </select>
    </div>
  );
}

/** Formulier voor aanmaken, bewerken en kopiëren van een toernooi (werkt zonder JavaScript). */
export function ToernooiFormulier({
  waarden,
  actie,
  knop,
  metStatus,
  gekopieerdVan,
  korteLink,
  typeVast,
}: {
  waarden: ToernooiInvoer;
  actie: (fd: FormData) => Promise<void>;
  knop: string;
  metStatus?: boolean;
  gekopieerdVan?: string;
  /** bij bewerken: de site (zonder https://) en de huidige korte naam */
  korteLink?: { site: string; naam: string };
  /** het type kan niet meer wijzigen (er zijn al inschrijvingen) */
  typeVast?: boolean;
}) {
  const f = waarden.speelformat, d = waarden.doorgang;
  return (
    <form action={actie} className="space-y-5">
      {gekopieerdVan && <input type="hidden" name="gekopieerd_van" value={gekopieerdVan} />}
      <section className="kaart space-y-4">
        <h2 className="text-lg font-bold">Algemeen</h2>
        <div>
          <label className="label" htmlFor="naam">Naam van het toernooi</label>
          <input className="invoer text-lg" id="naam" name="naam" required maxLength={120} defaultValue={waarden.naam} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="datum">Datum</label>
            <input className="invoer" id="datum" name="datum" type="date" required defaultValue={waarden.datum} />
          </div>
          <div>
            <label className="label" htmlFor="starttijd">Aanvang (optioneel)</label>
            <input className="invoer" id="starttijd" name="starttijd" type="time" defaultValue={waarden.starttijd?.slice(0, 5) ?? ""} />
          </div>
        </div>
        {korteLink && (
          <div>
            <label className="label" htmlFor="korte_naam">Korte link voor inschrijven</label>
            <div className="flex items-center overflow-hidden rounded-lg border border-rand focus-within:border-accent">
              <span className="shrink-0 bg-vlak2 px-3 py-2 text-gedempt">{korteLink.site}/</span>
              <input className="min-w-0 flex-1 bg-transparent px-2 py-2 outline-none" id="korte_naam" name="korte_naam" required maxLength={40}
                defaultValue={korteLink.naam} autoCapitalize="none" spellCheck={false} />
            </div>
            <p className="mt-1 text-sm text-gedempt">Kleine letters, cijfers en streepjes. Let op: wijzig je hem, dan werkt de oude link (en een al gedrukte poster) niet meer.</p>
          </div>
        )}
        <div>
          <label className="label" htmlFor="locatie">Locatie</label>
          <input className="invoer" id="locatie" name="locatie" maxLength={200} defaultValue={waarden.locatie} placeholder="Bijv. Clubhuis De Pijl, Dorpsstraat 1, Ergenshuizen" />
        </div>
        {metStatus && (
          <div>
            <label className="label" htmlFor="status">Status</label>
            <select className="invoer" id="status" name="status" defaultValue={waarden.status}>
              {(Object.keys(STATUS_LABEL) as ToernooiStatus[]).map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </div>
        )}
      </section>

      <section className="kaart space-y-4" data-soort-toernooi>
        <h2 className="text-lg font-bold">Soort toernooi</h2>
        <fieldset>
          <legend className="label">Type</legend>
          {typeVast && <input type="hidden" name="type" value={waarden.type} />}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {(Object.keys(TYPE_LABEL) as ToernooiType[]).map((k) => (
              <label key={k} className="flex min-h-12 items-center gap-3">
                <input type="radio" name="type" value={k} defaultChecked={waarden.type === k} disabled={typeVast} className="size-5 accent-accent" /> {TYPE_LABEL[k]}
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-gedempt">
            {typeVast ? "Er zijn al inschrijvingen, daarom kan het type niet meer wijzigen." : "Bij koppels schrijven twee spelers zich samen in (met eventueel een teamnaam). Ligt vast zodra er inschrijvingen zijn."}
          </p>
        </fieldset>
        <fieldset>
          <legend className="label">Modus</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {(Object.keys(MODUS_LABEL) as ToernooiModus[]).map((k) => (
              <label key={k} className="flex min-h-12 items-center gap-3">
                <input type="radio" name="modus" value={k} defaultChecked={waarden.modus === k} className="size-5 accent-accent" /> {MODUS_LABEL[k]}
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-gedempt">Handmatig: eindstanden en winnaars aantikken aan de wedstrijdtafel, met briefjes. Tablet per bord: bij elk bord een tablet waarop de wedstrijd beurt voor beurt wordt gescoord (per bord terug te zetten naar handmatig). Kan later nog wijzigen.</p>
        </fieldset>
      </section>

      <section className="kaart space-y-4">
        <h2 className="text-lg font-bold">Deelname</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Getal naam="borden" label="Aantal dartborden" waarde={waarden.borden} min={1} max={64} />
          <Getal naam="max_deelnemers" label="Maximaal aantal deelnemers" waarde={waarden.max_deelnemers ?? ""} min={2} max={1024} hint="Spelers, of bij koppels het aantal koppels. Leeg = geen maximum. Daarboven: wachtlijst." />
          <div>
            <label className="label" htmlFor="inschrijfgeld">Inschrijfgeld (€)</label>
            <input className="invoer" id="inschrijfgeld" name="inschrijfgeld" inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" defaultValue={(waarden.inschrijfgeld_centen / 100).toFixed(2).replace(".", ",")} />
            <select className="invoer mt-2" id="inschrijfgeld_per" name="inschrijfgeld_per" defaultValue={waarden.inschrijfgeld_per} aria-label="Inschrijfgeld bij koppels">
              <option value="deelnemer">Bij koppels: per koppel</option>
              <option value="persoon">Bij koppels: per persoon</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="inschrijving_sluit_op">Voorinschrijving sluit op (optioneel)</label>
          <input className="invoer sm:max-w-xs" id="inschrijving_sluit_op" name="inschrijving_sluit_op" type="datetime-local" defaultValue={isoNaarLokaal(waarden.inschrijving_sluit_op)} />
        </div>
        <div>
          <p className="label">Ook opgeven via de telefoon (optioneel)</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="invoer" id="opgeven_naam" name="opgeven_naam" maxLength={60} aria-label="Naam" placeholder="Naam, bijv. Jan" defaultValue={waarden.opgeven_naam ?? ""} />
            <input className="invoer" id="opgeven_telefoon" name="opgeven_telefoon" type="tel" inputMode="tel" aria-label="06-nummer" placeholder="06-12345678"
              defaultValue={waarden.opgeven_telefoon ? mobielTekst(waarden.opgeven_telefoon) : ""} />
          </div>
          <p className="mt-1 text-sm text-gedempt">Staat op de poster: wie geen QR-code wil scannen, kan zich via WhatsApp of bellen opgeven. Het nummer is dan voor iedereen zichtbaar.</p>
        </div>
        <div>
          <label className="label" htmlFor="poster_opmerking">Opmerking op de poster (optioneel)</label>
          <textarea className="invoer" id="poster_opmerking" name="poster_opmerking" rows={3} maxLength={200}
            placeholder="Bijv. Alleen voor leden · Minimumleeftijd 16 jaar · Zelf pijlen meenemen" defaultValue={waarden.poster_opmerking ?? ""} />
          <p className="mt-1 text-sm text-gedempt">Bijvoorbeeld voorwaarden. Maximaal 200 tekens en 3 regels.</p>
        </div>
      </section>

      <section className="kaart space-y-4">
        <h2 className="text-lg font-bold">Speelformat</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label className="label" htmlFor="startscore">Startscore</label>
            <select className="invoer" id="startscore" name="startscore" defaultValue={f.startscore}>
              {[301, 501, 701].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <BestOf naam="poule_best_of" label="Poule" waarde={f.poule_best_of} />
          <BestOf naam="ko_best_of" label="Knock-out" waarde={f.ko_best_of} />
          <BestOf naam="finale_best_of" label="Finale" waarde={f.finale_best_of} />
        </div>
        <details className="rounded-xl border border-rand p-3" open={Object.keys(f.ronden ?? {}).length > 0} data-bo-rondes>
          <summary className="cursor-pointer font-semibold">Best of per knock-outronde (optioneel)</summary>
          <p className="mt-2 text-sm text-gedempt">
            Bijvoorbeeld de kwartfinales best of 5 en de halve finales best of 7. Een ronde zonder eigen keuze volgt de knock-out hierboven.
            Aan de wedstrijdtafel kun je dit tijdens het toernooi nog aanpassen.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-5">
            {KO_RONDEN.map(({ sleutel, label }) => (
              <div key={sleutel}>
                <label className="label" htmlFor={`bo_ronde_${sleutel}`}>{label}</label>
                <select className="invoer" id={`bo_ronde_${sleutel}`} name={`bo_ronde_${sleutel}`} defaultValue={f.ronden?.[sleutel] ?? ""}>
                  <option value="">Zoals knock-out</option>
                  {[1, 3, 5, 7, 9, 11, 13].map((n) => <option key={n} value={n}>Best of {n}</option>)}
                </select>
              </div>
            ))}
          </div>
        </details>
        <details className="rounded-xl border border-rand p-3" open={Object.keys(waarden.formats ?? {}).length > 0} data-formats>
          <summary className="cursor-pointer font-semibold">Scoren op de tablet: per fase (optioneel)</summary>
          <p className="mt-2 text-sm text-gedempt">
            Alleen voor borden met een tablet. Standaard: de startscore hierboven, single in, double out, geen sets.
            Met sets is de best of hierboven het aantal legs per set.
          </p>
          <div className="mt-3 space-y-3">
            {FASEN.map(({ fase, label }) => {
              const ff = waarden.formats?.[fase] ?? {};
              return (
                <fieldset key={fase} className="grid items-end gap-3 sm:grid-cols-[7rem_repeat(4,1fr)]">
                  <legend className="sr-only">{label}</legend>
                  <span className="font-semibold sm:pb-2">{label}</span>
                  <Keuze naam={`f_${fase}_start`} label="Start" waarde={ff.start ?? ""} opties={[["", `Zoals boven (${f.startscore})`], ...STARTSCORES.map((n) => [String(n), String(n)] as [string, string])]} />
                  <Keuze naam={`f_${fase}_in`} label="In" waarde={ff.in ?? "single"} opties={[["single", "Single in"], ["double", "Double in"]]} />
                  <Keuze naam={`f_${fase}_uit`} label="Uit" waarde={ff.uit ?? "double"} opties={[["double", "Double out"], ["master", "Master out"], ["single", "Single out"]]} />
                  <Keuze naam={`f_${fase}_sets`} label="Sets" waarde={ff.sets ?? 1} opties={[["1", "Geen sets"], ["3", "Best of 3 sets"], ["5", "Best of 5 sets"], ["7", "Best of 7 sets"]]} />
                </fieldset>
              );
            })}
          </div>
        </details>
      </section>

      <section className="kaart space-y-4">
        <h2 className="text-lg font-bold">Doorgangsregels</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="winnaars">Naar de Winnaarsronde</label>
            <select className="invoer" id="winnaars" name="winnaars" defaultValue={d.winnaars}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? "Alleen plaats 1" : `Plaats 1 t/m ${n}`}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="verliezers">Naar de Verliezersronde (de plekken daarna)</label>
            <select className="invoer" id="verliezers" name="verliezers" defaultValue={d.verliezers}>
              <option value={0}>Geen verliezersronde</option>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} plek{n > 1 ? "ken" : ""}</option>)}
              <option value={-1}>Alle overige spelers</option>
            </select>
          </div>
        </div>
        <details className="rounded-lg border border-rand p-3" open={!!(d.per_grootte && Object.keys(d.per_grootte).length) || !!d.aanvullen} data-doorgang-meer>
          <summary className="cursor-pointer font-semibold">Per poulegrootte en aanvullen</summary>
          <p className="mt-2 text-sm text-gedempt">
            Laat bij grotere poules meer spelers doorgaan, bijvoorbeeld poule van 5: plaats 1 t/m 3. Leeg = zoals hierboven.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {DOORGANG_GROOTTEN.map((g) => (
              <div key={g}>
                <label className="label" htmlFor={"door_" + g}>Poule van {g}</label>
                <select className="invoer" id={"door_" + g} name={"door_" + g} defaultValue={d.per_grootte?.[String(g)] ?? ""}>
                  <option value="">Zoals hierboven</option>
                  {Array.from({ length: g - 1 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Plaats 1 t/m {n}</option>)}
                </select>
              </div>
            ))}
          </div>
          <label className="mt-3 flex items-start gap-2">
            <input type="checkbox" name="aanvullen" className="mt-1 size-5 accent-accent" defaultChecked={!!d.aanvullen} />
            <span><b>Winnaarsronde aanvullen tot 4/8/16/32</b> met de beste volgende nummers (bijv. de beste nummers 3), in plaats van vrijlotingen.
              <span className="block text-sm text-gedempt">Met uitslagen van de tablets rekent de app wie de besten zijn (winst%, legsaldo, gemiddelde). Zonder uitslagen kies je aan de wedstrijdtafel.</span></span>
          </label>
        </details>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="label">Wedstrijd om de 3e/4e plaats</legend>
          <label className="knop cursor-pointer has-[:checked]:border-accent">
            <input type="checkbox" name="derde_plaats_wr" className="size-5 accent-accent" defaultChecked={d.derde_plaats_wr} /> Winnaarsronde
          </label>
          <label className="knop cursor-pointer has-[:checked]:border-accent">
            <input type="checkbox" name="derde_plaats_vr" className="size-5 accent-accent" defaultChecked={d.derde_plaats_vr} /> Verliezersronde
          </label>
        </fieldset>
      </section>

      <div className="flex flex-wrap gap-3">
        <button className="knop-primair text-lg">{knop}</button>
      </div>
    </form>
  );
}

function Keuze({ naam, label, waarde, opties }: { naam: string; label: string; waarde: string | number; opties: [string, string][] }) {
  return (
    <div>
      <label className="label" htmlFor={naam}>{label}</label>
      <select className="invoer" id={naam} name={naam} defaultValue={String(waarde)}>
        {opties.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
      </select>
    </div>
  );
}
