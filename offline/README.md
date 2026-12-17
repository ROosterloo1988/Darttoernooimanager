# Flightboard (offline)

*Elke pijl, elk bord, live.*

Offline webapp voor het beheren van een darttoernooi op één tablet.

**Als webapp:** zet de map online (bijv. GitHub Pages) en open de website op de tablet. Na de eerste keer werkt
hij offline en kun je hem installeren als app (Safari: Deel → Zet op beginscherm; Chrome: App installeren).

**Als los bestand:** open `darttoernooi.html` in de browser van de tablet (Chrome/Safari).
Er is geen internet nodig. Alle gegevens worden automatisch in de browser opgeslagen.
Maak tussendoor een back-up via **Beheer → Back-up exporteren**.

Stappen: Inschrijven → Poules (voorstel kiezen, loten, verplaatsen) → Eindstanden per poule
→ Knock-out (winnaars- en verliezersronde) → Briefjes / Overzicht.
Elke stap is terug te draaien met **↶ Ongedaan** bovenin. Met 🌙/☀️ wissel je tussen een licht en donker thema.

## Afdrukken

Tab **Afdrukken** (eerst een voorbeeld, dan printen op A4). Alles is vooraf ingevuld met namen, bordnummers en tellers:

- Poule-indeling om op te hangen
- Poulebladen: uitslagentabel (kruistabel, voor/tegen/saldo, 180/HF, plaats) en speelvolgorde met teller
- Wedstrijdbriefjes poules en knock-out (4 per A4, met legs, 180, HF, winnaar en teller)
- Knock-outschema's (liggend) en lege briefjes

**Lege formulieren** (vooraf printen, met de hand invullen als er geen printer is): inschrijflijst, poule-indeling,
poulebladen en wedstrijdbriefjes voor poules van 3 t/m 8 (speelvolgorde en teller per wedstrijd staan al vast met
letters A, B, C…), knock-outschema's voor 4/8/16/32 spelers en lege briefjes. Klaar om te printen in `voorbeelden/leeg/`.

Voorbeelden staan in `voorbeelden/`, schermafbeeldingen in `schermafbeeldingen/`.

## Tests

```bash
node tests/logic.test.js     # logica: 8/13/24/37 deelnemers × 2/4/6 borden, alle voorstellen, volledige simulatie
node tests/matrix.test.js    # overzichtstabel per combinatie: schema's, byes en teller-regel
node tests/ui.smoke.js       # klikt complete toernooien door in Chromium (Playwright)
node tests/print.pdf.js      # maakt de voorbeeld-PDF's in voorbeelden/
node tests/pwa.test.js       # webapp: service worker, manifest en offline openen
```
