# v2 – Fase 10: generale repetitie

Branch `claude/v2-fase10-generale-repetitie` (vanaf fase 9). Eén migratie, alleen additief:
`20261230000100_v2_oefentoernooi.sql` (kolom `toernooien.oefen`, standaard `false`).

Doel: het eerste echte toernooi met tablets goed laten verlopen. Eerst oefenen met de echte tablets, en op de dag
een controlelijst die zegt wat je doet als er iets misgaat.

## Oefentoernooi

Toernooien → **Oefentoernooi** (`/toernooien/oefenen`).

- Kies enkel of koppels, 8 tot 32 deelnemers en het aantal borden.
- Je krijgt een toernooi met de modus **Tablet per bord**, inschrijving open, en verzonnen spelers
  ("Oefenspeler 1", …; bij koppels "Oefenkoppel 1") die **al zijn ingecheckt**. Je kunt dus meteen tablets
  koppelen en de inschrijving sluiten.
- Een badge "Oefentoernooi" op de kaart en in de kop. Op het overzicht staat wat je moet doen.
- Het oefentoernooi komt **niet in de historie**, ook niet als je het afrondt.
- **Verwijderen ruimt alles op**: de oefenspelers (de bestaande trigger `_losse_speler_opruimen` verwijdert spelers
  die nergens anders aan meedoen) en de gekoppelde tablets (die horen bij het toernooi).
- Het maken gaat met de bestaande functies (`inschrijving_toevoegen` en `koppel_toevoegen` met "ter plekke").
  Er is geen nieuwe schrijffunctie nodig.

![Oefentoernooi maken](fase10/01-oefentoernooi-maken.png)
![Overzicht van een oefentoernooi](fase10/02-overzicht.png)

## Draaiboek

Toernooien → **Draaiboek** (`/draaiboek`). Eén pagina met afvinkvakjes, af te drukken op twee A4'tjes:

1. **Vooraf**: generale repetitie, instellingen, tablets en reserve, de app op het beginscherm, wifi, papier als
   terugval.
2. **Opbouw**: tablets koppelen, alles "Online", publieksscherm, live meekijken, inchecken.
3. **Start**: inschrijving sluiten, indeling vastzetten, elk bord een wedstrijd, back-up.
4. **Afsluiten**: afronden, back-up, live uit, tablets ontkoppelen.
5. **Als er iets misgaat**: negen situaties met wat je doet (geen verbinding, wifi weg, tablet kapot, verkeerd bord,
   verkeerde score, verkeerde uitslag, de tafel grijpt in, onbesliste poule, server weg).

Alles wat het draaiboek belooft, is getest. Eén belofte was nog niet getest: een **reservetablet** die je via
"Andere tablet" aan een bord koppelt, neemt de lopende wedstrijd over met alle beurten die al verstuurd waren.
Die test staat nu in `oefenen.e2e.mjs`.

![Draaiboek](fase10/03-draaiboek.png)

## Gevonden bij de generale repetitie (simulator)

Bij de volledige regressie draaide de simulator met veel seeds. Dat leverde één echte fout op en twee fouten in de
simulator zelf:

- **Knock-out: lopende wedstrijd kon toch vervallen (server, sinds fase 9).** Maakt de tafel een uitslag ongedaan
  terwijl een tablet twee verzoeken tegelijk doet, dan zette het eerste verzoek de lopende wedstrijd terug op het
  bord. Het tweede werkte verder met de oude stand en annuleerde de wedstrijd alsnog. `koLopendBewaren` geeft nu
  altijd de verse stand terug.
- **Simulator: tablet stopte na "toernooi klaar".** Werd daarna de finale ongedaan gemaakt, dan bevestigde niemand
  hem opnieuw. De virtuele tablet blijft nu ophalen, net als de echte.
- **Simulator: verkeerd geteld.** Een knock-outwedstrijd die vervalt omdat hij afhing van een ongedane uitslag, telt
  als terecht vervallen, ook als de uitslag daarna alweer bevestigd is. De simulator legt dat vast op het moment
  van ongedaan maken.

## Zo doe je de generale repetitie

1. Update de server (`sudo darttoernooi`) en maak een oefentoernooi met het echte aantal borden.
2. Koppel alle tablets (Borden) en zet het publieksscherm en live meekijken aan.
3. Start aan de wedstrijdtafel en speel op elke tablet een paar wedstrijden (snel: 180, 180, 141 uit).
4. Oefen minstens drie storingen uit het draaiboek, bijvoorbeeld: wifi van een tablet uit en aan, een reservetablet
   koppelen midden in een wedstrijd, en "Ongedaan" aan de tafel.
5. Speel de knock-out uit, rond af en verwijder het oefentoernooi.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/e2e/oefenen.e2e.mjs [map-voor-screenshots]   # 28 controles
```
