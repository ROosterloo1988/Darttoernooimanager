# Versie 2 – plan (stap 0)

Basis: tag `0.99`. Status: **wacht op akkoord**. Zie [`ARCHITECTURE.md`](../../ARCHITECTURE.md) voor hoe 0.99 werkt.

## 1. Analyse in het kort

- **Architectuur.**
  - Next.js-app (`apps/web`) op Supabase (Postgres + RLS, Auth, Realtime, Storage).
  - De logica staat in `packages/dartlogica`: pure TypeScript, getrouw aan de offline app.
- **Toernooiverloop.**
  - Het hele verloop is **één JSON-document** (`toernooi_stand.stand`, formaat v1 van de offline app) met versienummer.
  - Elke actie aan de wedstrijdtafel is `Stand → Stand`. Het opslaan gebeurt optimistisch met
    versiecontrole (`stand_opslaan`), en elke stap komt in `toernooi_stappen` voor ongedaan maken.
- **Toernooilogica** (`index.ts`):
  - poulevoorstellen, loten, `poolSchedule` (speelvolgorde met tellers);
  - `qualifiers` + `buildBracket` (byes, zelfde poule pas in de finale);
  - `koResolve`/`koRefresh` (afgeleide wedstrijden, bordtoewijzing, teller-regel), `koSetWinner`, `eindresultaten`.
  - Poulewedstrijden hebben in 0.99 géén uitslag, alleen de aangetikte eindvolgorde.
- **Realtime.**
  - Ingelogde schermen gebruiken `postgres_changes` op `toernooi_stand`/`inschrijvingen`.
  - Het publieksscherm krijgt een broadcast-seintje (`scherm:<code>`) en haalt dan alles op via een RPC.
- **Offline.**
  - PWA met service worker.
  - De wedstrijdtafel zet acties in een `localStorage`-wachtrij en voegt ze later samen (drieweg, met botsingsmelding).
- **Historie.** `toernooi_resultaten` per persoon per toernooi, gevuld bij afronden.

**Gevolg voor v2.** Alle toernooilogica werkt al op een id in `Stand.players`. Als dat id een **deelnemer** is
(speler óf koppel), dan werken poules, plaatsing, byes, "zelfde poule pas in de finale", bordtoewijzing en de
teller-regel voor koppels zonder één regel extra logica. Dat is de kern van het ontwerp.

## 2. Ontwerpkeuzes

### 2.1 Deelnemer
- **Enkel:** deelnemer-id = `persoon_id` (zoals nu; bestaande standen blijven geldig).
- **Koppels:** deelnemer-id = `inschrijving_id`. In de stand komt een optioneel veld:
  `players: [{ id, name: "Jan & Piet", leden?: [persoonA, persoonB] }]`.
  De offline app laat onbekende velden staan (`normalize` past de stand alleen aan, zonder iets weg te halen), dus back-ups blijven uitwisselbaar.
- Nieuw in `dartlogica`: `deelnemers.ts` met `deelnemerNaam`, `ledenVan` en `isKoppel`.
  Alle schermen (briefjes, schema's, publieksscherm, tablet) tonen namen via deze ene functie.
- **Teller bij koppels.** De regel blijft "verliezende deelnemer van de vorige wedstrijd op dit bord". De
  stand bewaart het koppel; de tablet vraagt welke speler telt en legt dat vast in `wedstrijden.teller_persoon`.

### 2.2 Tablet ↔ server
- Een tablet heeft **geen Supabase-account**. Bij het koppelen krijgt hij een willekeurig **apparaattoken**.
  Alleen de sha256 daarvan staat in `bord_apparaten`.
- De tablet praat met **Next.js route handlers** (`/api/bord/*`) die het token controleren. Die handlers doen
  de toernooilogica in TypeScript, met dezelfde `dartlogica` (`koSetWinner`, `koRefresh`, poulestand).
  Ze schrijven met de service-rol onder dezelfde versiecontrole als de wedstrijdtafel.
  Zo staat de logica op één plek en mag een tablet alleen wedstrijden van **zijn eigen bord** wijzigen.
- **Pushen.** Een database-trigger op `wedstrijden` en `bord_apparaten` stuurt een seintje (broadcast) op het
  privé-kanaal van het apparaat (`bord:<kanaal>`). Het patroon is hetzelfde als bij het publieksscherm.
  De tablet haalt daarna zijn bord op. Peilen is de terugval.
- **Toewijzen.** Wanneer `koRefresh` (of het poule-speelschema) een wedstrijd met twee bekende deelnemers
  op een tabletbord zet, maakt de server de rij in `wedstrijden` aan, met het format van die fase.
  Het teller-voorstel komt mee.

### 2.3 Scoren (X01)
- Nieuw: `packages/dartlogica/src/x01.ts`, een **pure reducer** van beurten naar de toestand. Die toestand
  omvat de rest per deelnemer, legs en sets, wie begint, wie gooit (koppels: A1, B1, A2, B2), bust, of de wedstrijd
  klaar is en een checkoutsuggestie.
- Onmogelijke scores staan in een vaste set (179, 178, 176, 175, 173, 172, 169, 166, 163). Bust is: rest < 0,
  rest 1 bij double out, of 0 zonder dubbel. Double in en master out horen er ook bij.
- **Ongedaan maken en corrigeren** veranderen beurten. Alles daarna wordt herberekend uit de lijst, zodat er
  nooit een losse "stand" uit de pas loopt. Ongedaan maken over een leg heen werkt vanzelf.
- Er is geen invoer per dart en geen invoer van alleen de uitslag. Een wedstrijd is pas klaar als de reducer
  dat zegt.

### 2.4 Offline en conflicten
- De tablet bewaart beurten in **IndexedDB** met een UUID per beurt, en stuurt ze in batches.
  De server doet `insert … on conflict (id) do nothing`. Bestaat het id al met een andere inhoud, dan is dat een conflict.
- Elke wedstrijd heeft een `versie`. Een wijziging door de admin (uitslag corrigeren, verplaatsen,
  handmatig afhandelen) verhoogt die. Stuurt een tablet daarna beurten op een oude versie, dan weigert de server.
  De tablet toont een duidelijke melding ("De wedstrijdtafel heeft deze wedstrijd aangepast") en neemt de
  serverstand over. Er wordt nooit stil overschreven.
- De tablet meldt zijn status (online, wachtrij, huidige stand) bij elke sync. Zo ziet de admin per bord het
  laatste contact.

### 2.5 Poules in tabletmodus
- Het poule-speelschema is `poolSchedule`, met een sleutel `P:<poule>:<nr>`. De tablet speelt het in volgorde af;
  de teller rouleert volgens hetzelfde schema.
- Nieuw: `poulestand.ts` berekent eerst punten (gewonnen wedstrijden) en daarna de instelbare tiebreakers:
  legsaldo, onderling resultaat, gemiddelde en gewonnen legs.
- Als alle wedstrijden bevestigd zijn, schrijft de server de berekende volgorde naar `pools[i].ranking`
  (optioneel veld `rankingBron: "auto"`). Tikt de organisator handmatig, dan wordt het `"handmatig"` en wint dat altijd.

### 2.6 Statistieken
- `statistieken.ts` berekent per wedstrijd per speler en per team, uit de beurten:
  - gemiddelde, first 9, 180/140+/100+;
  - hoogste finish, checkout-% (= checkouts / darts op dubbel), kortste leg (bij koppels per team).
- Het resultaat komt in `wedstrijd_statistieken` bij bevestigen en bij elke correctie.
- Ranglijsten per toernooi en de historie per speler zijn aggregaties daarover (filter enkel/koppels via `toernooien.type`).
- Handmatige wedstrijden hebben geen rij. De UI toont dan "geen statistieken (handmatig gespeeld)" en geen nullen.

### 2.7 Live meekijken
- `toernooien.live_openbaar` + `livecode` geven de pagina `/live/<code>`, zonder login.
- Lezen gaat via één RPC (`live_ophalen`). Updates komen via broadcast op `live:<code>`, met kleine
  wijzigingen (beurt toegevoegd, wedstrijd klaar), gebundeld tot maximaal ~1 per seconde per bord.
- Kijkers lezen dus niet allemaal de database bij elke beurt. Broadcast is gemaakt voor honderden luisteraars,
  en peilen blijft de terugval.
- Het publieksscherm krijgt de pagina "Live borden" in `schermPaginas`.

## 3. Datamodel

Het volledige concept staat in [`datamodel.sql`](datamodel.sql). Het is getest op de demodatabase in een
transactie: alle 5 bestaande toernooien worden `enkel`/`handmatig` en de 18 historieregels blijven ongewijzigd.
Het concept wordt **per fase** als echte migratie ingevoerd, telkens alleen het deel dat die fase nodig heeft.

| Wijziging | Waarvoor | Bestaande data |
|---|---|---|
| `toernooien`: `type`, `modus`, `formats`, `tiebreakers`, `inschrijfgeld_per`, `live_openbaar`, `livecode` | Instellingen v2 | defaults = gedrag 0.99 |
| `inschrijvingen.team_naam` + **`inschrijving_leden`** (2 spelers per koppel, met `actief_vanaf/tot` en `vervangen_door`) | Koppels, vervangen met historie | enkel ongewijzigd (`persoon_id`) |
| `toernooi_resultaten`: `inschrijving_id`, `team_naam` | Historie per speler, ook bij koppels (een rij per speler) | nullable |
| **`toernooi_borden`** (modus per bord) | Gemengd tablet/handmatig | – |
| **`bord_apparaten`**, **`bord_koppelcodes`** | Tablet koppelen, token, status, laatste contact | – |
| **`wedstrijden`**, **`wedstrijd_spelers`**, **`wedstrijd_legs`** | Gescoorde wedstrijden (alleen tabletborden), wie er speelde, wie begon | – |
| **`beurten`** (UUID van de tablet, `persoon_id`, `ongedaan`, `revisie`) | Elke beurt, idempotent, per speler | – |
| **`wedstrijd_statistieken`** | Afgeleide statistieken per speler en per team | – |

Een koppel is pas **Aanwezig** als beide actieve leden ingecheckt zijn. Een trigger zet dan `inschrijvingen.aanwezig_op`,
zodat `toernooi_starten` en het incheckscherm van 0.99 ongewijzigd blijven werken.

## 4. Fasen

Elke fase krijgt een eigen branch `claude/v2-faseN-…`, kleine commits en een samenvatting met testinstructies.
De productieserver volgt `claude/sharp-babbage-nvx9ee`; daar komt pas iets op na jouw akkoord (merge).
Na elke fase draait de **regressieset van 0.99** (alle e2e- en DB-tests) mee.

| Fase | Inhoud | Klaar als / testen |
|---|---|---|
| **1. Analyse** | Dit document, ARCHITECTURE.md, CLAUDE.md, conceptmigratie | ✔ (deze branch) |
| **2. Koppels** | Migratie deel 1+2. Type Enkel/Koppels en modus bij aanmaken. Inschrijven als koppel (voorinschrijving, inchecken per speler, ter plekke, offline import). Inschrijfgeld per koppel/persoon. Teamnaam of "Jan & Piet" overal (briefjes, schema's, scherm). Speler vervangen. Historie per speler. | Een koppeltoernooi helemaal **handmatig** uitspelen; e2e `koppels.e2e`; plus de regressie van 0.99 |
| **3. Tablet koppelen + pushen** | Migratie deel 3+4 (zonder beurten). Bordenbeheer met QR/6-cijferige code, apparaattoken, ontkoppelen/verhangen. Tablet-PWA `/bord` (liggend, wake lock). Automatisch pushen met wachtscherm, ronde, format en teller (koppels: teller-speler kiezen). Bord terug naar handmatig. | Twee browsers als tablet; wedstrijd verschijnt automatisch; een vreemd bord bewerken wordt geweigerd |
| **4. X01-scoren + knock-out** | `x01.ts` met unit-tests. Numpad, snelknoppen, bull-up/keuze, werpvolgorde bij koppels, bust en onmogelijke scores, checkoutsuggestie, uitgooivraag, undo/correctie. Samenvatting + bevestigen → `koSetWinner` → volgende wedstrijd gepusht. Formats per fase in de instellingen. | Knock-out volledig op tablets (enkel en koppels) |
| **5. Poules scoren** | Poulewedstrijden op de tablet in schemavolgorde, `poulestand.ts` met tiebreakers, automatische eindstand met handmatige overschrijving | Unit-tests voor de stand; e2e poule → knock-out |
| **6. Offline + sync** | IndexedDB-wachtrij, batchsync, idempotentie, versieconflicten met melding, statusindicator op de tablet en per bord in de admin | Test met netwerk uit/aan midden in een leg, dubbel verzenden, conflict door de admin |
| **7. Statistieken** | `statistieken.ts` + tabel, per wedstrijd, toernooiranglijsten (spelers/teams), historie per speler met filter, "geen statistieken" bij handmatig | Unit-tests per speler/team |
| **8. Live** | `/live/<code>` + QR, details per wedstrijd, poules/schema/statistieken, "Live borden" op het publieksscherm, gebundelde broadcast | Belastingtest met 16 borden en 300 kijkers (gesimuleerd) |
| **9. Simulator + testronde** | `tests/simulator/`: N virtuele tablets spelen een heel toernooi via de echte API (24 spelers/4 borden, 16 koppels/4 borden), met wegvallende verbindingen. Volledige regressieronde | Simulator groen, regressie groen |
| **10. Generale repetitie** | Oefentoernooi met verzonnen, ingecheckte spelers (modus tablet, niet in de historie, verwijderen ruimt op). Draaiboek met controlelijst en storingen (`/draaiboek`, af te drukken) | e2e `oefenen.e2e`; oefenen met echte tablets op de server |
| **11. Eerlijke vrijlotingen** | Bij dezelfde plek in de poule gaan vrijlotingen naar de beste poule-uitslag (winst%, legsaldo, gemiddelde, legs per wedstrijd), als alle poules met uitslagen gespeeld zijn; anders het lot zoals altijd | `knockout.test` |
| **12. Doorgang per poulegrootte en aanvullen** | Per poulegrootte een eigen aantal naar de winnaarsronde; winnaarsronde aanvullen tot 4/8/16/32 met de beste volgende nummers (uitslagen, anders kiest de tafel) | `knockout.test`, e2e `doorgang.e2e` |
| **13. Nieuw uiterlijk** | Huisstijl 2027: Inter, nieuw palet, glazen kopbalk, pil-navigatie, kaarten met gloed, vloeiende animaties; werking ongewijzigd | volledige regressieset |
| **14. Flightboard** | Nieuwe naam, logo en tagline ("Elke pijl, elk bord, live."); logo op inloggen, kopbalk, inschrijfpagina, publieksscherm (aan/uit), bordtablet en mails; manifests, meta en Open Graph; back-upformaat ongewijzigd | e2e `merk.e2e`, `fase2`, `fase6`, `offline`, offline `pwa.test` |
| **15. Scorebord-app** | De bordtablet als eigen app "Flightboard Scorebord" (eigen manifest-id, naam en icoon), los te installeren naast de beheer-app; installatieknop en uitleg op het koppelscherm | e2e `merk.e2e` |

## 5. Beslissingen waar ik je akkoord of keuze voor nodig heb

1. **Checkout-%.**
   - Mijn voorstel: de tablet vraagt "darts op dubbel" bij **elke beurt waarin uitgooien mogelijk was**
     (rest ≤ 170 en uitgooibaar), met grote knoppen 0/1/2/3. Bij de finish komt die vraag samen met het aantal darts.
   - Alternatief: alleen bij de finish vragen. Dat is minder tikken, maar dan is het checkout-% niet echt
     te berekenen; je hebt dan alleen het aantal finishes.
2. **Modus wisselen.**
   - Het type (Enkel/Koppels) ligt vast zodra de inschrijving open is.
   - De modus en de modus per bord mogen altijd wijzigen.
3. **Koppels in de offline app.** Die blijft enkel: de app toont "Jan & Piet" als naam. Importeren en
   exporteren van een koppeltoernooi werkt via het optionele veld `leden`.
4. **Branches.**
   - Per fase een branch vanaf de vorige fase. Je kunt elke fase apart bekijken en ik merge pas na akkoord.
   - De tag heet `0.99` (niet `v0.99`). Zal ik er ook een `v0.99` bij zetten?
