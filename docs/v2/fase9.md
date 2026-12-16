# v2 – Fase 9: simulator en testronde

Branch `claude/v2-fase9-simulator` (vanaf fase 8). Eerst alleen tests. De bevindingen zijn daarna opgelost, en er
is één wens bijgekomen: **best of per knock-outronde**. Twee additieve migraties:
`20261229000100_v2_best_of_per_ronde.sql` en `20261229000200_v2_ko_lopend.sql`.

## De simulator

`tests/simulator/` speelt een **heel toernooi** via de echte tablet-API, zoals echte tablets dat doen:

- `tablet.mjs`: een virtuele tablet met dezelfde logica als `components/bord/scoren.tsx`:
  - een lokale lijst die na elke wijziging helemaal verstuurd wordt;
  - de stand van de server overnemen bij een conflict;
  - bevestigen in een wachtrij;
  - een speler die gooit op een eigen niveau (uitgooien, bust, darts op dubbel, soms ongedaan maken), bij koppels
    met keuze van de startspelers.
- Storingen in het netwerk (per tablet, herhaalbaar met `--seed`):
  - verbinding valt weg voor 3–12 acties (de tablet speelt door en verstuurt alles bij herstel);
  - antwoord verloren nadat de server het verzoek al verwerkte;
  - verzoek dubbel tegelijk verstuurd;
  - tablet herstart (lokale lijst blijft, zoals in `localStorage`).
- Een virtuele **wedstrijdtafel**:
  - tikt onbesliste poules aan;
  - maakt de knock-out (winnaars- en verliezersronde);
  - maakt in de poules en in de knock-out elk twee keer de laatste bevestiging van een tablet ongedaan;
  - rondt af.
- Scenario's uit het plan: **24 spelers / 4 borden** (6 poules, 52 wedstrijden) en **16 koppels / 4 borden**
  (4 poules, 34 wedstrijden).

Controles na afloop:

- Het toernooi is afgerond en alle tablets zien "klaar".
- Er blijven geen wedstrijden hangen.
- Elke poule- en knock-outwedstrijd is op een tablet gespeeld en bevestigd.
- Elke uitslag in de stand komt overeen met de beurten in de database.
- Per wedstrijd heeft de tablet dezelfde beurten als de database.
- Er is geen invoer kwijtgeraakt door storingen.
- De statistieken kloppen per wedstrijd.
- De livepagina toont geen bezette borden meer en alle statistieken.

## Uitkomst

Acht seeds, telkens beide scenario's: **30/30 controles geslaagd per run**. Per run gemiddeld:

| Wat | Aantal |
|---|---|
| beurten | ~1.700 (enkel) en ~1.200 (koppels) |
| offline-periodes | 30–70 |
| verloren antwoorden | 35–50 |
| dubbele verzoeken | 30–55 |
| beurten kwijt door storingen | **0** |

Opnieuw versturen is veilig (beurten met een id), een verloren antwoord geeft geen conflict, en een dubbel
verstuurde bevestiging wordt niet geweigerd.

### Bevinding 1 (opgelost): ongedaan maken in de poules

Maakte de wedstrijdtafel de bevestiging van een **poulewedstrijd** ongedaan, dan kwam die wedstrijd weer op het
bord als eerste open wedstrijd in het schema. De volgende wedstrijd die daar al bezig was, **verviel** met al zijn
beurten.

**Oplossing:**
- `bordWeergave` krijgt de sleutel van de poulewedstrijd die op het bord al begonnen is (`actief`: status `bezig` of
  `uitgespeeld`). Zolang die open is, blijft hij staan.
- De ongedaan gemaakte wedstrijd komt daarna weer aan de beurt, als "uitgespeeld". De tablet bevestigt hem opnieuw.
- Dit geldt voor de tablet (`bordVoorTablet`, `nogOpBord`) en voor het overzicht Borden.

Getest:
- `poulestand.test.mjs` en `poules-api.test.mjs`: ongedaan terwijl wedstrijd 2 bezig is. Wedstrijd 2 blijft staan,
  daarna komt wedstrijd 1 terug en wordt opnieuw bevestigd.
- De simulator controleert dat er in de poules geen beurten meer vervallen.

### Bevinding 2 (opgelost): ongedaan maken in de knock-out

In de knock-out bepaalt de toernooistand welke wedstrijd op welk bord staat. "Ongedaan" zet de vorige stand terug,
dus ook de oude bordtoewijzing. Een knock-outwedstrijd die op dat bord al begonnen was, verviel dan met al zijn
beurten (bijvoorbeeld 36 in één run).

**Oplossing:**
- Haalt de tablet zijn bord op en loopt daar een knock-outwedstrijd (`bezig` of `uitgespeeld`) die in de stand op
  geen enkel bord staat, dan zet `koLopendTerugzetten` (`bord.ts`, puur) hem terug op dat bord. Voorwaarde: hij
  staat nog precies zo in het schema (speelbaar, geen winnaar, dezelfde deelnemers) en de deelnemers staan niet op
  een ander bord.
- De ongedaan gemaakte wedstrijd gaat terug in de wachtrij. `koRefresh` zet hem op het eerstvolgende vrije bord,
  als "uitgespeeld": de tablet bevestigt hem opnieuw (of de tafel past de uitslag aan).
- De server slaat de aangepaste stand op met `bord_api_ko_terugzetten` (alleen de service-rol, met versiecontrole).
  Er komt **geen stap in het logboek** bij. Zo werken "ongedaan" en "opnieuw" aan de tafel precies zoals voorheen.
- De wedstrijdtafel, het publieksscherm en de livepagina zien de aangepaste stand via realtime.
- Hangt de lopende wedstrijd af van de ongedane uitslag (een speler komt uit die wedstrijd), dan vervalt hij nog
  steeds. Dat is terecht: de deelnemers kunnen veranderen.

Getest:
- `knockout.test.mjs`: terugzetten, de ongedane wedstrijd in de wachtrij, en geen terugzetten bij een afhankelijke
  wedstrijd.
- `poules-api.test.mjs`: via de echte API. Ongedaan terwijl de volgende knock-outwedstrijd 3 beurten heeft. Hij
  blijft staan, met de beurten, ook in de stand van de tafel. Daarna komt de ongedane wedstrijd terug en wordt hij
  opnieuw bevestigd.
- De simulator maakt nu ook in de knock-out twee keer iets ongedaan. Hij controleert dat er geen beurten
  vervallen, behalve bij afhankelijke wedstrijden (die telt hij apart als "terecht").

## Best of per knock-outronde

Per ronde kan de best of anders zijn, bijvoorbeeld de kwartfinales best of 5 en de halve finales best of 7.

- **Stand:** optioneel `settings.bestOfRonden`, bijvoorbeeld `{ "1": 7, "2": 5, "derde": 3 }`.
  - De sleutel is het aantal rondes vóór de finale: `"1"` = halve finale, `"2"` = kwartfinale, enzovoort.
  - `"derde"` is de strijd om plek 3.
  - De finale blijft `bestOfFinal` volgen. Een ronde zonder eigen keuze volgt `bestOfKO`.
  - De offline app negeert en bewaart het veld (de instellingen worden samengevoegd met `Object.assign`).
- **Logica:** `bestOfVoor`, `rondeSleutel` en `koRondes` in `index.ts`.
  - `formatVoor` (de tablet) en de briefjes gebruiken `bestOfVoor`.
  - Het afdrukbare schema toont "· boN" per ronde, maar alleen als er een keuze per ronde is. Anders blijft de
    afdruk zoals in 0.99.
- **Toernooiformulier:** blok "Best of per knock-outronde (optioneel)", met halve finale, kwartfinale, achtste
  finale, zestiende finale en 3e/4e plaats. Het komt in `speelformat.ronden`. `toernooi_starten` zet het in de
  stand (nieuwe migratie; zonder `ronden` is de stand precies als voorheen).
- **Wedstrijdtafel:** tab Afdrukken, onder de best-of-keuzes. Het toont alleen de rondes die het schema heeft, en
  wijzigen gaat als een stap die ongedaan te maken is.

Getest:
- `knockout.test.mjs`: sleutels, standaard, keuzes, ongeldige waarden, tabletformat, JSON en afdruk.
- `poules-api.test.mjs`: de tablet krijgt een halve finale met best of 1.
- `best-of.e2e.mjs`: formulier (opslaan en bewerken), de stand na het sluiten van de inschrijving, de keuze aan de
  wedstrijdtafel en het afdrukbare schema.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/simulator/simulator.mjs                 # beide scenario's met storingen
node tests/simulator/simulator.mjs koppels --seed=5
node tests/simulator/simulator.mjs enkel --rustig  # zonder storingen
```

De volledige regressieronde staat hieronder in de samenvatting van de fase.

## Volledige regressieronde

Na `db reset` per test, met de app op :3000, na de oplossingen en best of per ronde: **alles groen**.

- `offline.e2e` faalde één keer (1 controle) en slaagde bij de herhaling.
- `live-api` faalde soms op het seintje "wedstrijd begonnen". Na `SUBSCRIBED` duurt het even voordat berichten
  uit de database aankomen, en de test verstuurde binnen 20 ms. De test wacht nu een halve seconde.

| Deel | Uitkomst |
|---|---|
| Logica (`dartlogica`, `x01`, `poulestand`, `wedstrijdstatistieken`, `live`, `sync`, `knockout`) | 5.415 controles, 0 fouten |
| Database en API (`rls` … `live-api`, 14 sets) | 518 controles, 0 fouten |
| Simulator (beide scenario's, nu ook ongedaan in de knock-out) | 34/34 |
| Browser (`fase1..6`, `afronden-knop`, `best-of` en 11 andere sets) | 598 controles, 0 fouten |
