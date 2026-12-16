# v2 – Fase 3: tablet koppelen en wedstrijden pushen

Branch `claude/v2-fase3-tablet` (vanaf fase 2). Migratie: `supabase/migrations/20261225000100_v2_borden_tablets.sql`.
De migratie is alleen additief. Bestaande en handmatige toernooien merken er niets van: zij krijgen geen tabblad
"Borden" en geen tablets.

## Wat is er veranderd

- **Tabblad Borden** (alleen bij de modus "Tablet per bord"). Per bord zie je:
  - de modus: **📱 Tablet** of **✍️ Handmatig**, per bord te wisselen (bijv. als een tablet uitvalt);
  - wat er nu op het bord staat;
  - de gekoppelde tablet met naam (aantikken om te wijzigen), **Online** of "laatst gezien";
  - de knoppen **Tablet koppelen**, **Andere tablet**, **Verhangen naar…** en **Ontkoppelen**.
    Verhangen naar een bord waar al een tablet hangt, wisselt de twee tablets om.
- **Tablet koppelen.**
  - Je krijgt een QR-code en een code van 6 cijfers. De code is 10 minuten geldig en werkt één keer.
  - De tablet scant de QR-code met de camera, of opent `/bord` en typt de code.
  - Het venster sluit vanzelf zodra de tablet gekoppeld is.
  - Koppel je een nieuwe tablet aan een bord met al een tablet, dan wordt de oude ontkoppeld.
- **De tablet (`/bord`).** Bedoeld voor liggend gebruik, installeerbaar als eigen app "Bordtablet"
  (schermvullend, liggend). Het scherm blijft aan (wake lock). Het menu (⋮) heeft **Schermvullend** en
  **Ontkoppelen**. Bovenaan staan het bordnummer, het toernooi, de verbinding en de klok.
  - **Voor de start:** "Wachten op de start".
  - **Poulefase:** het speelschema van de poule(s) op dit bord, met de teller per wedstrijd. De eindstand
    tik je in deze fase nog aan de wedstrijdtafel aan; het scoren van poules volgt in fase 5.
  - **Knock-out:** de wedstrijd die de wedstrijdtafel op dit bord zet, met:
    - de ronde en grote namen (bij koppels de teamnaam met de spelers eronder);
    - het format, bijv. "501 · double out · best of 3 legs" (finale: best of van de finale);
    - de teller volgens de bestaande teller-regel;
    - een melding "Nieuwe wedstrijd op dit bord!" met een trilsignaal.
  - **Koppels:** de tablet vraagt welke speler van het tellende koppel telt. De keuze wordt opgeslagen.
  - **Handmatig bord:** "Dit bord wordt handmatig afgehandeld".
  - Als het bord uit staat, de tablet niet aan een bord hangt of het toernooi klaar is, zegt de tablet dat.
  - **Ontkoppeld:** de tablet valt terug op het koppelscherm, met een melding.
- **Automatisch pushen.** Elke wijziging seint de tablets direct (binnen ±1 seconde), met als terugval
  ophalen elke 20 seconden. Dat geldt voor:
  - de stand: een uitslag, een verplaatsing, een andere teller;
  - het bord: handmatig of tablet, verhangen, ontkoppelen.
  De uitslag geef je in deze fase nog aan de wedstrijdtafel; scoren op de tablet volgt in fase 4.

## Hoe het werkt (kort)

- **Geen dubbele logica.** Welke wedstrijd op welk bord staat en wie telt, komt uit de bestaande knock-outlogica.
  `bord.ts` in `@dart/logica` vertaalt de stand naar wat één bord toont.
- **Tablet zonder account.**
  - Bij het koppelen krijgt de tablet een willekeurig apparaattoken. Alleen de sha256 daarvan staat in de database.
  - De tablet praat met `/api/bord`, `/api/bord/koppelen`, `/api/bord/teller` en `/api/bord/ontkoppelen`.
  - Daarachter staan functies (`bord_api_*`) die alleen de server mag aanroepen. Zij bepalen uit het token welk
    bord het is, dus een tablet kan alleen zijn eigen bord bewerken. Een poging op een ander bord geeft 403.
  - Het raden van koppelcodes wordt afgeremd: hoogstens 20 pogingen per 10 minuten per adres.
- **Wedstrijden.**
  - Staat er een wedstrijd op een tabletbord, dan zet de server die klaar in `wedstrijden`. Daarbij komen het
    format, het tellende koppel en de spelers (`wedstrijd_spelers`, ook na een vervanging).
  - Handelt de wedstrijdtafel de wedstrijd zelf af, of gaat het bord naar handmatig, dan vervalt die rij. Er komen dus geen
    statistieken bij handmatig gespeelde wedstrijden.
- **Seintjes.** Er gaat geen inhoud mee, alleen "haal je bord op", via een geheim kanaal per tablet.
- `/bord` en `/live` zijn nu gereserveerd en kunnen geen korte inschrijflink meer zijn. Een bestaande korte
  link `bord` wordt `bord-xxxx`.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/bord-api.test.mjs              # API + database: 44 controles
node tests/e2e/borden.e2e.mjs [map]       # browser met 3 tablets: 33 controles
```

**Zelf proberen** met twee browservensters:
1. Maak een toernooi met de modus **Tablet per bord** en 2 borden.
2. Open **Borden** → **Tablet koppelen** bij bord 1.
3. Open in het tweede venster (of op een tablet) `/bord` en typ de code, of scan de QR-code.
4. Start het toernooi en ga naar de knock-out. De wedstrijd van bord 1 verschijnt vanzelf op de tablet.
5. Zet een winnaar aan de wedstrijdtafel. De tablet gaat vanzelf door naar de volgende wedstrijd of het wachtscherm.
6. Zet bord 1 op **Handmatig**, of ontkoppel de tablet, en kijk wat de tablet doet.

De regressieset van 0.99 (e2e fase 1–6, afronden-knop en de DB-tests) is groen. Zie de samenvatting in de chat.

## Nog niet in deze fase

- Scoren op de tablet (X01, numpad, legs, uitgooien) en de uitslag automatisch doorzetten: **fase 4**.
- Formats per fase (301/701, double in, master out, sets) in de instellingen: **fase 4**.
- Poules spelen op de tablet en de automatische poulestand: **fase 5**.
- Offline wachtrij op de tablet: **fase 6**. Nu toont de tablet "Geen verbinding" en haalt hij zijn bord opnieuw op
  zodra de verbinding terug is.
