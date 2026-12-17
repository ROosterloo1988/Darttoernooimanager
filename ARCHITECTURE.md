# Architectuur – Flightboard

Flightboard heette tot fase 14 "Darttoernooi". In de code, op de server en in het back-upformaat staat die oude naam
nog op een paar plekken, bewust: de opdracht `sudo darttoernooi`, de map `/opt/darttoernooi`, de containers, het
bestand `offline/darttoernooi.html` (start-URL van geïnstalleerde apps) en `app: "darttoernooi"` in back-ups.

Stand van zaken: versie **0.99** (git-tag `0.99`). Wat er voor versie 2 bij komt staat in
[`docs/v2/PLAN.md`](docs/v2/PLAN.md).

## Overzicht

```
                ┌───────────────────────── apps/web (Next.js 16, React 19, Tailwind 4) ─────────────────────────┐
 organisator ──▶│ beheer (dashboard, toernooien, inschrijvingen, spelers, sponsoren, historie, account, beheer) │
 tablet tafel ─▶│ wedstrijdtafel  (/toernooien/[id]/...)  – offline-wachtrij, realtime                          │
 bezoeker ─────▶│ inschrijfpagina (/<korte-naam>, /inschrijven/[slug])  – geen login                            │
 tv/beamer ────▶│ publieksscherm  (/scherm/[64-tekens-code], /s/<code>)  – geen login                           │
                └──────────────┬──────────────────────────────────────────────────────────────┬───────────────┘
                               │ supabase-js (anon-key + sessie)                              │ server actions
                               ▼                                                              ▼  (service-rol waar nodig)
                ┌──────────── Supabase (Postgres + RLS, Auth, Realtime, Storage) ────────────┐
                │ tabellen + security-definer-functies (RPC), realtime-publicatie, logo-opslag │
                └────────────────────────────────────────────────────────────────────────────┘
 packages/dartlogica (@dart/logica): pure TypeScript, gedeeld door browser en server
 offline/darttoernooi.html: de oorspronkelijke offline app (één HTML-bestand), zelfde logica en JSON-formaat
```

- **Monorepo** met npm-workspaces: `apps/web` en `packages/dartlogica`.
- **Zelf hosten**: `install.sh` installeert alles met één commando: Docker, Supabase self-hosted en de app.
  Daarna is `sudo darttoernooi` de updater; die voert ook nieuwe migraties uit.
  De server volgt de branch waarvan geïnstalleerd is.

## Mappen

| Map | Inhoud |
|---|---|
| `apps/web/app` | Routes. `(app)` = ingelogd beheer, `(auth)` = inloggen/registreren, `(openbaar)` = inschrijfpagina's en korte links, `scherm/` + `s/` = publieksscherm |
| `apps/web/components` | UI. `wedstrijdtafel/` (tafel, knock-out, weergaven, afdrukken, importeren), `publieksscherm/`, formulieren |
| `apps/web/lib` | Server- en clientcode: `acties/` (server actions), `supabase/` (clients), `wedstrijdtafel/gebruik-stand.ts` (gedeelde stand + offline-wachtrij), mail, links, QR |
| `apps/web/proxy.ts` | Toegang per route: openbaar, beschermd of korte link |
| `packages/dartlogica/src` | `index.ts` toernooilogica · `sync.ts` verschil/samenvoegen/back-ups · `scherm.ts` pagina's van het publieksscherm · `afdrukken.ts` A4-afdrukken |
| `supabase/migrations` | Schema, RLS en RPC's per fase (`2026121x…`) |
| `supabase/seed.sql` | Demo-gegevens: organisator@demo.nl / darts123 |
| `tests/` | Unit/DB-tests (`*.test.mjs`) en browsertests (`e2e/*.e2e.mjs`, Playwright) |
| `offline/` | Offline app en eigen tests |
| `deploy/`, `install.sh`, `docker-compose.yml` | Zelf hosten |

## Datamodel (0.99)

| Tabel | Doel |
|---|---|
| `profielen` | Account (1-op-1 met `auth.users`), rol `beheerder`/`organisator`, organisatienaam, logo, blokkade |
| `toernooien` | Gegevens, `borden`, `speelformat` (jsonb: startscore, best of poule/ko/finale), `doorgang` (jsonb), `status` (concept → inschrijving → bezig → afgerond), publieke slug, `korte_naam`, `schermcode` + `schermkort`, `scherm` (jsonb-instellingen), posterinstellingen |
| `toernooi_medewerkers`, `uitnodigingen` | Medewerkers per toernooi (via uitnodigingslink) |
| `personen` | Vaste spelers per organisator, alleen naam (AVG) |
| `inschrijvingen` | Eén speler (`persoon_id`) in één toernooi. Status aangemeld/wachtlijst/afgemeld, `betaald_op`, `aanwezig_op`, contactgegevens (AVG: hier, niet bij de persoon) |
| `betalingen` | Handmatige betalingen, voorbereid op Mollie |
| `toernooi_stand` | **De hele toernooistand als één JSON-document** (`stand`) met `versie` |
| `toernooi_stappen` | Laatste 60 stappen (voor/na) voor ongedaan maken/opnieuw |
| `toernooi_resultaten` | Eindresultaat per persoon per toernooi (bij afronden), basis voor de historie |
| `sponsoren`, `toernooi_sponsoren` | Sponsorbibliotheek per organisator, keuze per toernooi met hoofdsponsor |

**Rechten.** Alle tabellen hebben RLS. `mag_bedienen(toernooi)` geldt voor de eigenaar of een medewerker.
Schrijven naar de stand, inschrijvingen en betalingen gaat via `security definer`-functies (RPC's).
Openbare pagina's lezen alleen via RPC's die op code werken: `inschrijfpagina`, `scherm_ophalen`,
`korte_link`, `scherm_kort`.

## De toernooistand (JSON, v1)

Het hart van het toernooiverloop is `Stand` uit `packages/dartlogica/src/index.ts`. Het formaat is
**exact gelijk aan de offline app**, zodat back-ups in beide richtingen uitwisselbaar zijn.

```
Stand { v:1, name, phase: register|pools|poolplay|knockout, players:[{id,name}], settings, plan,
        pools:[{name, board, players:[id], ranking:[id]}],
        ko:{ brackets:{W,L}, m:{ "<br>:<ronde>:<i>": Meta{winner, board, teller, …} }, boards:[{n, matchId, log, off}] } }
```

- **Spelers** in de stand zijn `persoon_id`'s. `toernooi_starten` vult de stand met de aanwezige inschrijvingen.
- **Poules.**
  - `proposals`/`evalPlan` doen voorstellen.
  - `poulesLoten` deelt in en `assignBoards` geeft de borden.
  - `poolSchedule` maakt de speelvolgorde met tellers.
  - De eindstand wordt **handmatig aangetikt**: `plaatsTikken` vult `ranking`.
- **Knock-out.**
  - `qualifiers` bepaalt wie doorgaat.
  - `buildBracket` doet de plaatsing, met byes en "zelfde poule pas in de finale".
    Zijn alle poules met uitslagen gespeeld, dan krijgt het een sterkte mee (`deelnemerSterkte` in
    `poulestand.ts`): bij dezelfde plek gaan byes naar de beste poule-uitslag. Anders beslist het lot.
  - `doorgang(st)` bepaalt wie naar welke ronde gaat: per poulegrootte (`doorPerGrootte`) en eventueel aangevuld
    tot een macht van 2 (`aanvullen`, met `aanvulKeuze` van de tafel als er niets te vergelijken is).
  - `koResolve` leidt de wedstrijden af (id `W:r:i`, `L:r:i`, `W:T` voor de 3e plaats).
  - `koSetWinner` legt de winnaar vast.
  - `koRefresh` doet de bordtoewijzing en de tellers, met de **teller-regel** (`suggestTeller`): de verliezer
    van de vorige wedstrijd op dat bord, anders een uitgeschakelde speler die het minst vaak geteld heeft.
  - **Best of** (v2): `bestOfVoor(settings, d)`. De finale volgt `bestOfFinal`. Een andere ronde volgt
    `settings.bestOfRonden[rondeSleutel(d)]` als die er is (optioneel; `"1"` = halve finale, `"2"` = kwartfinale, …,
    `"derde"` = 3e/4e plaats), anders `bestOfKO`. Instellen kan in het toernooiformulier (`speelformat.ronden`,
    gaat bij `toernooi_starten` mee in de stand) en aan de wedstrijdtafel (tab Afdrukken).
  - **Ongedaan met tablets** (v2): loopt er op een bord al een knock-outwedstrijd die door "ongedaan" van dat bord
    verdwijnt, dan zet `koLopendTerugzetten` (in `bord.ts`) hem terug, als hij nog precies zo speelbaar is.
    De server slaat dat op met `bord_api_ko_terugzetten` (zonder stap in het logboek).
- **Afronden.** `eindresultaten(st)` gaat via de RPC `toernooi_afronden` naar `toernooi_resultaten`.

Er zijn **geen losse wedstrijd-records**: een knock-outwedstrijd bestaat alleen als afgeleide van de stand.
Poulewedstrijden hebben geen uitslag, alleen een eindvolgorde.

## Versie 2: deelnemers en koppels (fase 2)

- **Deelnemer.** `toernooien.type` is `enkel` of `koppels`. Een inschrijving is één deelnemer.
  - Bij koppels is `inschrijvingen.persoon_id` speler 1 en staan beide spelers in `inschrijving_leden`.
  - Daar staan ook vervangen spelers, met `actief_tot`/`vervangen_door`.
- **In de stand.** Bij koppels is de deelnemer de inschrijving: `players: [{ id: inschrijving_id, name, leden: [persoonA, persoonB] }]`.
  - De naam is de teamnaam of "Jan & Piet" (`koppelNaam` in `deelnemers.ts`; in SQL `_koppel_naam`).
  - Alle toernooilogica blijft ongewijzigd, want die werkt op het deelnemer-id.
- **Aanwezig.** Een koppel is aanwezig als beide actieve spelers zijn ingecheckt (`lid_aanwezig`).
  `inschrijvingen.aanwezig_op` volgt automatisch, zodat `toernooi_starten`, het incheckscherm en het
  publieksscherm net zo blijven werken.
- **Historie.** `toernooi_afronden` geeft bij koppels elke speler een eigen rij met dezelfde plek, met
  `inschrijving_id` en `team_naam`. Invallers en vervangen spelers krijgen ook een rij.
- **Modus.** `toernooien.modus` is `handmatig` (gedrag van 0.99) of `tablet`. Die laatste wordt vanaf v2-fase 3 gebruikt.

## Versie 2: borden en tablets (fase 3)

- **Modus per bord.** `toernooi_borden` bevat alleen uitzonderingen; anders geldt `toernooien.modus`
  (`_bord_modus`).
- **Tablets.**
  - `bord_apparaten` bevat per tablet de sha256 van het apparaattoken, een geheim kanaal, het bord en "laatst gezien".
  - Koppelen gaat met `bord_koppelcodes`: 6 cijfers, 10 minuten geldig, één keer te gebruiken.
  - De tablet (`/bord`) heeft geen account. Hij praat met de route handlers `/api/bord/*` (`lib/bord/server.ts`).
  - Die roepen met de service-rol de functies `bord_api_*` aan. Deze bepalen uit de token-hash welk bord het is.
- **Wat een bord toont** komt uit `@dart/logica/bord` (`bordWeergave`). Dat leunt op `koResolve`/`koRefresh`:
  de wedstrijd die de stand op het bord zet, met de teller-regel.
- **Klaarzetten.**
  - Bij het ophalen zet de server die wedstrijd klaar in `wedstrijden` (+ `wedstrijd_spelers`).
  - Een openstaande rij die niet meer klopt, vervalt (`geannuleerd`).
  - Handmatige borden krijgen geen rijen.
- **Push.** Triggers op `toernooi_stand`, `toernooien`, `toernooi_borden`, `wedstrijden` en `bord_apparaten`
  sturen een seintje zonder inhoud op `bord:<kanaal>` (`_bord_seintje`). De tablet haalt dan zijn bord op, en peilt
  elke 20 s als terugval.

## Versie 2: scoren op de tablet (fase 4)

- **X01-logica** staat in `@dart/logica/x01` (`x01Toestand`): rest per deelnemer, bust, onmogelijke scores,
  checkout-advies, legs en sets, wie begint (wisselt per leg), bij koppels de werpvolgorde vanaf de gekozen
  startspelers, en de statistiek per deelnemer en per persoon. Tablet en server rekenen met dezelfde functie.
- **Format per fase.** `toernooien.formats` (`{poule?, ko?, finale?}` met start, in, uit, sets) vult de best of
  uit `speelformat` aan (`formatVoor` in `@dart/logica/bord`). `{}` = 501, single in, double out, geen sets.
- **Opslaan.** De tablet bewaart de hele beurtenlijst (met `ongedaan`) in `localStorage` en stuurt na elke wijziging
  alles naar `/api/bord/beurten`. Dat is idempotent: de server rekent na met `x01Toestand`, werkt `beurten` en
  `wedstrijd_legs` bij en zet de status van `wedstrijden` (klaar → bezig → uitgespeeld). Zonder verbinding
  probeert de tablet het elke 5 s en bij `online` opnieuw.
- **Versie.** `wedstrijden.versie` verandert alleen als de wedstrijdtafel/server de wedstrijd aanpast (niet door
  beurten of de tellerkeuze). Een oude versie geeft `{ok:false, reden:'versie'}` met de stand van de server.
- **Bevestigen.** `/api/bord/bevestigen` zet met `koSetWinner` de winnaar in de stand (`bord_api_uitslag`, met
  versiecontrole en een stap "Bord N (tablet): X wint 2–1 van Y"). `koRefresh` zet daarna de volgende wedstrijd
  klaar. Draait de tafel de uitslag terug, dan gaat de wedstrijd terug naar `uitgespeeld`.

## Versie 2: poules scoren (fase 5)

- De uitslag van een poulewedstrijd staat in de stand: `pools[i].uitslagen` (optioneel, per wedstrijdnummer
  in `poolSchedule`). `@dart/logica/poulestand` rekent daaruit de stand (punten, dan `settings.tiebreakers`).
- `bordWeergave` geeft in de poulefase de eerste wedstrijd zonder uitslag (`huidig`, sleutel `P:<poule>:<nr>`);
  de server zet die klaar zoals een knock-outwedstrijd.
- Bevestigen gaat via `pouleUitslagZetten`. Is de poule compleet en niet handmatig aangetikt
  (`rankingBron !== "handmatig"`), dan vult `pouleAutoStand` de `ranking` (`rankingBron: "auto"`).
  Aantikken aan de tafel (`plaatsTikkenHandmatig`) wint altijd.

## Versie 2: de tablet zonder verbinding (fase 6)

- `public/sw.js` bewaart ook `/bord` (eerst het netwerk, anders de bewaarde pagina). Het laatst opgehaalde bord
  staat in `localStorage` (`dt-bord-laatst`), dus de tablet start ook zonder verbinding met zijn wedstrijd.
- Het scoren houdt per wedstrijd de hele lijst bij (`dt-bord-w-<id>`) met `vuil`, `open` (aantal niet verzonden
  wijzigingen) en `bevestigen` (uitslag in de wachtrij). Verzenden is idempotent: steeds de hele lijst.
  Een oudere serverstand overschrijft nooit nieuwere invoer op de tablet; een versiewijziging door de tafel wel.
- Bij elke melding stuurt de tablet `scoorStatus` mee (stand, wachtrij, bevestigen, laatste sync). De server
  schoont die op (`schoneStatus`) en bewaart hem in `bord_apparaten.status`; het bordenoverzicht toont hem.
- Conflict met de tafel: `/beurten` en `/bevestigen` controleren eerst of de wedstrijd nog op het bord staat
  (`nogOpBord`). Zo niet, dan vervalt hij (`geannuleerd`) en meldt de tablet dat. Een andere winnaar in de stand
  wordt nooit stil overschreven.
- Waarom `localStorage` en geen IndexedDB: de gegevens zijn klein (één wedstrijd), het moet synchroon bij elke
  tik bewaard zijn, en het overleeft herladen. Zo werkt de wedstrijdtafel ook al.

## Versie 2: statistieken (fase 7)

- `@dart/logica/statistieken`: `wedstrijdRegels` maakt uit de X01-toestand regels per speler (enkel) of per team
  plus per speler (koppels); `totaal` telt op (gemiddelde, first 9, checkout-%); `ranglijst` sorteert.
- Tabel `wedstrijd_statistieken` (migratie `20261227000100`): de server schrijft de regels na elke opgeslagen
  beurtenlijst (`bord_api_statistieken`), dus correcties en ongedaan maken lopen vanzelf mee. Ranglijsten en
  historie tellen alleen bevestigde wedstrijden. Ontbrekende regels vult `lib/statistieken.ts` aan uit de beurten.
- Pagina's: `/toernooien/[id]/statistieken` (alleen met tablets) en een blok in `/spelers/[id]` met het filter
  enkel/koppels. Handmatig gespeeld = "geen statistieken (handmatig gespeeld)", nooit nullen.

## Versie 2: live meekijken (fase 8)

- Openbare pagina `/live/<livecode>` (geen login, `noindex`). De organisator zet het aan op de schermpagina
  (`live_zetten`); standaard staat het uit. Een nieuwe code maakt de oude link ongeldig.
- Lezen: één RPC `live_ophalen` (stand, borden met hun beurten, namen van koppelspelers, bevestigde statistieken),
  plus `live_wedstrijd` voor het detail van één wedstrijd. Geen tokens of id's van apparaten.
- Bijwerken via broadcast op `live:<livecode>`:
  - `bord`: de korte stand van één bord (`@dart/logica/live` → `liveBord`, ±0,9 kB). De web-app stuurt die na een
    opgeslagen beurtenlijst via `live_sturen`, **gebundeld tot ±1 per seconde per wedstrijd** (`bundel`, eerste
    direct, daarna één nabericht met de laatste stand). Kijkers verwerken het zonder databasevraag (`bordBijwerken`).
  - `wijziging`: triggers bij een andere stand of wedstrijdstatus; kijkers halen dan opnieuw op, met 0,3–2,5 s
    willekeurige vertraging. Peilen (60 s) is de terugval.
- Het publieksscherm krijgt dezelfde berichten op `scherm:<schermcode>` en toont de pagina "Live borden"
  (instelling `live_borden`) met een QR-code naar de livepagina als live meekijken aan staat.
- Realtime-limieten: Supabase staat standaard 200 verbindingen toe. `deploy/docker-compose.server.yml` zet
  `TENANT_MAX_*` hoger (2000 verbindingen, 500 aanmeldingen/s).

## Hoe opslaan, realtime en offline werken

1. **Opslaan met versiecontrole.**
   - Een actie aan de wedstrijdtafel is een functie `Stand → Stand` (`gebruik-stand.ts`).
   - De client voert die lokaal uit en stuurt de nieuwe stand naar `stand_opslaan(toernooi, versie, stand, label)`.
   - Is de versie verouderd, dan krijgt de client de serverstand terug en voert de actie daar opnieuw op uit.
   - Elke stap komt in `toernooi_stappen`. Ongedaan maken en opnieuw doen gelden voor alle apparaten.
2. **Realtime.**
   - Wedstrijdtafel en incheckscherm luisteren met `postgres_changes` op `toernooi_stand` en `inschrijvingen`
     (met RLS).
   - Het publieksscherm is anoniem. Het krijgt via een trigger een **broadcast-seintje** op kanaal
     `scherm:<schermcode>` (`realtime.send`) en haalt dan `scherm_ophalen` op, met peilen als terugval.
3. **Offline (fase 6).**
   - Service worker `public/sw.js` en installeerbaar als PWA.
   - Valt de verbinding weg, dan blijven acties werken. Ze komen in een wachtrij in `localStorage`, als
     verschillen (`sync.verschil`).
   - Bij herstel worden ze in volgorde opgeslagen. Na een herlaadbeurt gaat het met drieweg-samenvoegen
     (`sync.samenvoegen`), waarbij echte botsingen worden gemeld en overgeslagen.
4. **Offline app.**
   - `offline/darttoernooi.html` bevat dezelfde logica in JavaScript.
   - `tests/dartlogica.test.mjs` bewaakt dat beide versies hetzelfde doen.
   - Importeren (`sync.backupLezen` + `spelers_koppelen`) koppelt offline id's aan personen.

## Testen

| Commando | Wat |
|---|---|
| `node tests/dartlogica.test.mjs`, `sync`, `scherm`, `stand` | Pure logica |
| `node tests/rls.test.mjs`, `inschrijvingen`, `sponsoren`, `statistieken`, `import` | Tegen lokale Supabase (`npx supabase start` + `db reset`) |
| `node tests/e2e/faseN.e2e.mjs` e.a. | Browser (Playwright) tegen `next start -p 3000` |
| `node tests/bord-api.test.mjs`, `node tests/e2e/borden.e2e.mjs` | Tablets (v2-fase 3): API en browser, met de app op :3000 |
| `node tests/x01.test.mjs`, `node tests/scoren-api.test.mjs`, `node tests/e2e/scoren.e2e.mjs` | Scoren (v2-fase 4): logica, API en een staande tablet |
| `node tests/poulestand.test.mjs`, `node tests/poules-api.test.mjs`, `node tests/e2e/poules.e2e.mjs` | Poules scoren (v2-fase 5) |
| `node tests/offline-api.test.mjs`, `node tests/e2e/offline.e2e.mjs` | Tablet zonder verbinding (v2-fase 6): dubbel verzenden, status, conflict met de tafel |
| `node tests/wedstrijdstatistieken.test.mjs`, `node tests/statistieken-api.test.mjs`, `node tests/e2e/statistieken.e2e.mjs` | Statistieken (v2-fase 7): logica, opslaan + RLS, pagina's |
| `node tests/live.test.mjs`, `node tests/live-api.test.mjs`, `node tests/e2e/live.e2e.mjs` | Live meekijken (v2-fase 8): logica, DB + realtime, telefoon en publieksscherm |
| `node tests/live-belasting.mjs` | Belastingtest: 16 borden, 300 kijkers (verhoog eerst de realtime-limieten, zie `docs/v2/fase8.md`) |
| `node tests/knockout.test.mjs`, `node tests/e2e/best-of.e2e.mjs` | Knock-out: best of per ronde, ongedaan met tablets (v2-fase 9) en vrijlotingen op poule-uitslag (v2-fase 11) |
| `node tests/e2e/doorgang.e2e.mjs` | Doorgang per poulegrootte en de winnaarsronde aanvullen (v2-fase 12) |
| `node tests/e2e/oefenen.e2e.mjs` | Generale repetitie: oefentoernooi, reservetablet, draaiboek (v2-fase 10) |
| `node tests/simulator/simulator.mjs [enkel\|koppels] [--seed=N] [--rustig]` | Simulator (v2-fase 9): virtuele tablets spelen een heel toernooi met storingen, daarna alles nagerekend |
| `npm run test:offline` | Offline app |

De e2e-tests van fase 1–6 vormen samen de regressieset voor 0.99.
