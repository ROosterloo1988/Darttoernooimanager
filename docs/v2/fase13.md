# Fase 13: nieuw uiterlijk

Een frissere, rustigere en "2027" uitstraling. Er is niets aan de werking veranderd: dezelfde knoppen, teksten en
stappen. Alleen de vormgeving is anders.

## Wat er anders is

- **Lettertype Inter** (variabel, wordt met de app meegeleverd, geen externe bron nodig).
- **Nieuw kleurenpalet**: dieper zwart-blauw, met smaragdgroen als accent. Op de achtergrond ligt een zachte gloed.
- **Glazen kopbalk** die blijft staan bij het scrollen. Hij heeft een logo-tegel en een avatar met je initiaal.
- **Menu's en tabbladen als pillen** (gesegmenteerde balk), ook aan de wedstrijdtafel.
- **Kaarten** met grotere afronding, een subtiele lichtrand en een "lift" bij hover.
  Een lopend toernooi krijgt een groene gloed.
- **Datumtegel** (dag + maand) op de toernooikaarten. Het dashboard heeft een groet ("Goedenavond, Jan") en
  een samenvatting (bezig · gepland · gespeeld).
- **Statuspillen met een stip**. De stip van "Bezig" pulseert.
- **Primaire knoppen** met een verloop en een gloed. Invoervelden krijgen een duidelijke focusring.
- **Inlogpagina** met een dartbord-motief op de achtergrond.
- **Openbare inschrijfpagina**: een grote titel en info-chips. Op de telefoon past alles netjes.
- **Wedstrijdtafel**: dezelfde huisstijl, met glazen kaarten en dialogen die zacht openen boven een vervaagde achtergrond.
- **Vloeiende animaties** bij het verschijnen van inhoud en bij hover.
  Wie in het systeem "minder beweging" heeft ingesteld, krijgt geen animaties.
- **Afdrukken** blijft wit papier met zwarte tekst.

## Voor en na

| Voor | Na |
|---|---|
| ![](fase13/voor-desk-2-dashboard.png) | ![](fase13/na-desk-2-dashboard.png) |
| ![](fase13/voor-desk-5-tafel.png) | ![](fase13/na-desk-5-tafel.png) |
| ![](fase13/voor-desk-1-inloggen.png) | ![](fase13/na-desk-1-inloggen.png) |
| ![](fase13/voor-tel-6-inschrijven.png) | ![](fase13/na-tel-6-inschrijven.png) |

## Testen

- Volledige regressieset (`tests/e2e/fase1..12`, `afronden-knop`, `doorgang`, DB-tests): alle teksten en
  data-attributen zijn ongewijzigd.
- Handmatig: open het dashboard, een toernooi, de wedstrijdtafel en de openbare inschrijfpagina, zowel op de
  computer als op de telefoon.

## Technisch

- `apps/web/app/globals.css`: palet, lettertype, achtergrondlaag (`body::before`), utilities (`knop`, `kaart`,
  `pil`, `paginakop`, …).
- `components/wedstrijdtafel/tafel.css`: blok "v2 huisstijl (2027)", alleen onder `.tafel`.
- Nieuwe afhankelijkheid: `@fontsource-variable/inter`.
