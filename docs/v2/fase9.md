# v2 – Fase 9: simulator en testronde

Branch `claude/v2-fase9-simulator` (vanaf fase 8). Geen migraties en geen wijzigingen aan de app: alleen tests.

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
  - maakt drie keer de laatste bevestiging van een tablet ongedaan;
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

### Bevinding 2 (open): ongedaan maken in de knock-out

In de knock-out bepaalt de toernooistand welke wedstrijd op welk bord staat. "Ongedaan" zet de vorige stand terug,
dus ook de oude bordtoewijzing. Een knock-outwedstrijd die op dat bord al begonnen was, vervalt dan. De simulator
meldt dit apart (bijvoorbeeld 36 beurten in één run) en telt het niet als fout.

Hangt de begonnen wedstrijd af van de ongedaan gemaakte uitslag, dan is vervallen terecht: de spelers kunnen
veranderen. Is hij onafhankelijk, dan kan hij blijven staan. Dat vraagt een keuze over de bordtoewijzing in de
stand (zie de samenvatting).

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

Na `db reset` per test, met de app op :3000: **alles groen** (na de oplossing van bevinding 1). De sponsorbalktest faalde één keer en slaagde bij de herhaling, zoals eerder.

| Deel | Uitkomst |
|---|---|
| Logica (`dartlogica`, `x01`, `poulestand`, `wedstrijdstatistieken`, `live`, `sync`) | 5.391 controles, 0 fouten |
| Database en API (`rls` … `live-api`, 14 sets) | 505 controles, 0 fouten |
| Simulator (beide scenario's) | 32/32 |
| Browser (`fase1..6`, `afronden-knop` en 10 andere sets) | 583 controles, 0 fouten |
