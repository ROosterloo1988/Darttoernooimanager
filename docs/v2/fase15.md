# Fase 15: aparte Scorebord-app voor de bordtablet

## Probleem

Was de beheer-app al op een tablet geïnstalleerd, dan bood Chrome op `/bord` geen eigen app meer aan. De beheer-app
geldt voor de hele site (`/`), dus Chrome zag de bordpagina als onderdeel van die app.

## Wat er veranderd is

- **De bordtablet is een eigen app: "Flightboard Scorebord"** (op het beginscherm: "Scorebord"). Het manifest heeft een
  eigen `id` (`/bord`) en een eigen bereik (`/bord`). De beheer-app heeft nu ook een expliciete `id` (`/dashboard`).
  Beide `id`'s zijn gelijk aan wat Chrome al automatisch gebruikte, dus al geïnstalleerde apps blijven dezelfde app.
- **Eigen icoon.** Het Scorebord-icoon is een omgekeerde tegel: groen-cyaan met een donker merkteken. Zo zie je op de
  tablet in één oogopslag welke app het scorebord is. Op iPad wordt het ook als beginschermicoon gebruikt.
- **Knop "Scorebord-app installeren"** op het koppelscherm, en in het ⋮-menu van een gekoppelde tablet. De knop
  verschijnt zodra Chrome de installatie aanbiedt en opent dan de installatievraag van Chrome.
- **Geopend in de beheer-app?** Dan verschijnt uitleg: open `…/bord` in Chrome (niet in de app) en kies
  Installeren, of ⋮ → App installeren.
- **Anders** (Safari, of de vraag is eerder weggeklikt) staat er een korte tip: Chrome ⋮ → App installeren,
  Safari Deel → Zet op beginscherm.
- In de bord-app zelf staan het Scorebord-icoon en "Flightboard Scorebord" op het koppelscherm en de wachtschermen.

![Iconen: beheer-app en Scorebord-app](fase15/iconen.png)

| Koppelscherm | Geopend in de beheer-app |
|---|---|
| ![](fase15/05-bordtablet.png) | ![](fase15/06-bord-in-beheerapp.png) |

## Android: niet naast de beheer-app

Op Android kijkt Chrome of er al een app is die het adres `/bord` kan openen. De beheer-app geldt voor de hele site,
dus zolang die op de tablet staat, zegt Chrome dat de Scorebord-app "al geïnstalleerd" is, of biedt het "Openen in
Flightboard" aan. Twee apps op hetzelfde adres kunnen daarom niet naast elkaar staan. **Een tablet aan het bord heeft
de beheer-app niet nodig: verwijder die daar.**

De bordpagina herkent dat zelf. Het manifest van de Scorebord-app verwijst naar de beheer-app
(`related_applications`), zodat Chrome via `navigator.getInstalledRelatedApps()` kan melden dat die erop staat.
In dat geval, of als de pagina in de beheer-app geopend is, staat er uitleg met de stappen.

![Uitleg als de beheer-app op de tablet staat](fase15/07-beheerapp-aanwezig.png)

## Zo installeer je de Scorebord-app op een tablet

1. Staat de Flightboard-beheerapp op de tablet? Verwijder die eerst (icoon ingedrukt houden → Verwijderen).
2. Open in **Chrome** `https://<jouw-adres>/bord`.
3. Tik op **Scorebord-app installeren**. Zie je die knop niet, kies dan ⋮ → **App installeren** (of
   "Toevoegen aan startscherm").
4. Start voortaan het **Scorebord**-icoon. Die opent schermvullend op het bord.

Een al geïnstalleerde bordtablet-app krijgt de nieuwe naam en het nieuwe icoon vanzelf; Chrome controleert dat
ongeveer één keer per dag en vraagt soms om bevestiging. Gebeurt dat niet, verwijder de app dan en zet hem er
opnieuw op. De koppeling met het bord blijft bewaard.

## Testen

`tests/e2e/merk.e2e.mjs` (48 controles) controleert onder meer:
- het manifest van de Scorebord-app: `id`, naam, bereik en iconen;
- dat Chrome de bordpagina als installeerbaar ziet (geen installatiefouten);
- het beginschermicoon voor iPad;
- de knop, met een nagebootste installatievraag van Chrome;
- de uitleg in de beheer-app, en als de browser meldt dat de beheer-app op de tablet staat;
- dat de Scorebord-app zelf geen installatie-uitleg toont.
