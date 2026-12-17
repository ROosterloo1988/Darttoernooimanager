# Fase 14: Flightboard

Het product heet voortaan **Flightboard**, met de tagline **"Elke pijl, elk bord, live."**

![Flightboard](../../apps/web/public/merk/flightboard-logo-donker.png)

## Release-notes

- **Nieuwe naam en nieuw logo.** Het icoon is een donkere tegel met een bordring en een pijl die in de roos landt.
  De kleuren zijn smaragdgroen dat overloopt in cyaan. De huisstijl gebruikt die kleuren nu ook: primaire knoppen
  hebben hetzelfde groen-cyaan verloop.
- **Inloggen en registreren:** het logo met tagline staat boven het formulier.
- **Kopbalk:** het Flightboard-icoon staat links. Op brede schermen staat het woordmerk ernaast, gevolgd door de
  naam (en het logo) van je vereniging.
- **Openbare inschrijfpagina:** onderaan staat klein "Mogelijk gemaakt door Flightboard".
- **Publieksscherm:** rechtsboven staat een klein, gedempt Flightboard-logo. Het is duidelijk kleiner dan de
  toernooinaam en de sponsoren. Uitzetten kan per toernooi: Publieksscherm → Schermindeling → "Flightboard-logo".
  Het logo staat standaard aan, ook bij bestaande toernooien.
- **Bordtablet:** het icoon staat op het koppelscherm en op de wachtschermen.
- **Mails:** de voettekst van de bevestigingsmails bevat "Flightboard · Elke pijl, elk bord, live."
- **Delen van links:** de omschrijving en de Open Graph-afbeelding (`flightboard-logo-donker.png`) zorgen voor een
  nette preview in WhatsApp, Facebook en dergelijke.
- **Offline app:** de titel, het manifest en de iconen heten ook Flightboard.

### Let op na het bijwerken

- **Geïnstalleerde apps** (beheer-app, bordtablets, offline app) halen de nieuwe naam en iconen op omdat de
  cache van de service worker een nieuwe versie heeft (`v2`). Open de app daarvoor één keer met internet.
- **Het icoon op het beginscherm** verandert op sommige tablets (vooral iPad/Safari) niet vanzelf. Verwijder de app dan
  van het beginscherm en zet hem er opnieuw op (Safari: Deel → Zet op beginscherm; Chrome: App installeren).
  Bij een bordtablet blijft de koppeling met het bord bewaard.
- **Open de wedstrijdtafel na de update één keer met internet** op elk apparaat dat hem offline moet kunnen
  openen. De oude bewaarde pagina's worden bij de cachewissel opgeruimd; de stand zelf blijft gewoon bewaard.
- **Mailafzender:** een afzender die je al hebt ingesteld blijft staan. In de mails staat als naam toch al de naam
  van je vereniging. Wil je de standaardnaam ook aanpassen, gebruik dan bijvoorbeeld
  `sudo darttoernooi --afzender "Flightboard <toernooi@jouwdomein.nl>"`.

## Wat bewust niet is veranderd

- `app: "darttoernooi"` in het back-upformaat. Oude en nieuwe back-ups blijven over en weer te importeren.
- De bestandsnaam `offline/darttoernooi.html`: dat is de start-URL van geïnstalleerde apps.
- "Darttoernooi" als soort evenement: de standaardnaam van een nieuw toernooi en de poster.
- Servermappen (`/opt/darttoernooi`), de opdracht `sudo darttoernooi`, containernamen, de `package.json`-naam en de
  deploy-configuratie.

## Schermafbeeldingen

| Registreren | Kopbalk en dashboard |
|---|---|
| ![](fase14/01-registreren.png) | ![](fase14/02-dashboard.png) |

| Inschrijfpagina (telefoon) | Publieksscherm | Bordtablet |
|---|---|---|
| ![](fase14/03-inschrijfpagina.png) | ![](fase14/04-publieksscherm.png) | ![](fase14/05-bordtablet.png) |

## Testen

- Nieuw: `tests/e2e/merk.e2e.mjs` (33 controles). Die controleert het logo met tagline op inloggen/registreren, de
  titels, de meta description, Open Graph, de manifests, de iconen en de cacheversie, plus de kopbalk, de voetregel,
  het publieksscherm (aan/uit) en de bordtablet.
- `fase2.e2e`: de tagline staat in de voettekst van de mail.
- `fase6.e2e` en `offline.e2e`: manifestnaam en de nieuwe cachenamen.
- `offline/tests/pwa.test.js`: manifestnaam Flightboard.

## Technisch

- `apps/web/lib/merk.ts`: naam, tagline en omschrijving (één plek).
- `apps/web/components/merk.tsx`: `FlightboardIcoon`, `Woordmerk`, `Tagline`, `LogoMetTagline` en `MogelijkGemaakt`.
- `apps/web/public/merk/`: `flightboard-icoon.svg`, `flightboard-icoon-maskable.svg`, `flightboard-teken.svg` (zonder
  tegel), `flightboard-logo-donker.png` (1200×630, og:image), `flightboard-logo-licht.png` en `flightboard-logo-wit.png`
  (transparant, voor lichte en donkere achtergronden).
- De iconen (`icoon*.png`, `favicon.ico`, `offline/icons/*`) komen uit dezelfde SVG.
- De scherminstelling `flightboard_logo` is optioneel in de `scherm`-JSON. Er is geen migratie nodig: ontbreekt de
  instelling, dan staat het logo aan.
- De service workers gebruiken `dt-statisch-v2`/`dt-paginas-v2` (web) en `darttoernooi-v2` (offline).
