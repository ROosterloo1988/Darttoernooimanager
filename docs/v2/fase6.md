# v2 – Fase 6: de tablet zonder verbinding

Branch `claude/v2-fase6-offline` (vanaf fase 5). Geen nieuwe migratie: de status van de tablet staat in de
bestaande kolom `bord_apparaten.status`. Handmatige borden en de wedstrijdtafel werken als in 0.99.

## Wat is er veranderd

- **Doorscoren zonder internet.** Valt de wifi weg, dan scoort de tablet gewoon door. Bovenaan staat
  "Geen verbinding: 5 wijzigingen nog niet verzonden". Zodra er weer verbinding is, gaat alles vanzelf.
- **Herladen of herstarten zonder verbinding.** De pagina `/bord` en het laatst bekende bord staan op de
  tablet. Na herladen staat dezelfde wedstrijd met dezelfde stand er weer.
- **Bevestigen zonder verbinding.** "Uitslag bevestigen" komt in de wachtrij:
  "Uitslag wordt verzonden zodra er verbinding is". Bij herstel gaan eerst de beurten en dan de uitslag.
  Daarna verschijnt de volgende wedstrijd.
- **Dubbel verzenden kan geen kwaad.** De tablet stuurt steeds de hele lijst beurten. Twee keer (of tegelijk)
  verzenden geeft geen dubbele beurten en geen dubbele uitslag.
- **Conflict met de wedstrijdtafel.** Voert de tafel de uitslag in terwijl de tablet offline is, dan wint de
  tafel. De tablet meldt "De wedstrijdtafel heeft deze wedstrijd afgehandeld… De invoer op deze tablet
  vervalt" en gaat door naar de volgende wedstrijd. Een andere winnaar wordt nooit stil overschreven.
- **Status per bord voor de admin** (Borden): de stand ("Leg 2 · 121–301 (legs 1–0)"), wijzigingen die nog niet
  verzonden zijn, een uitslag die op verbinding wacht, de laatste synchronisatie en "Offline sinds 11:01".
  Ook een poulewedstrijd staat nu bij "Nu:".

![Offline scoren](fase6/01-offline-scoren.png) ![Bevestigen in de wachtrij](fase6/03-bevestigen-in-wachtrij.png)
![Conflict met de tafel](fase6/04-conflict.png)

![Bordenoverzicht met een offline tablet](fase6/02-admin-offline.png)

## Keuze: localStorage in plaats van IndexedDB

Het plan noemde een IndexedDB-wachtrij. Het is `localStorage` geworden, net als bij de wedstrijdtafel:
de gegevens zijn klein (één wedstrijd per tablet), ze moeten **synchroon** bij elke tik bewaard zijn (ook als de
tablet direct daarna uitvalt) en ze overleven herladen en herstarten. De wachtrij is geen lijst losse berichten
maar de hele toestand van de wedstrijd; verzenden is daardoor idempotent.

## Techniek in het kort

- `components/bord/scoren.tsx`: `Lokaal` met `vuil`, `open`, `bevestigen`; `overnemen` (serverstand alleen als die
  niet achterloopt), `bevestigNu`, `verweesdeInvoer`, `scoorStatus`.
- `components/bord/bordtablet.tsx`: start met `dt-bord-laatst`, stuurt `scoorStatus` mee, bericht bovenaan.
- `lib/bord/server.ts`: `schoneStatus` (alleen bekende velden, begrensd) en `nogOpBord` (conflict met de tafel).
- `components/borden-beheer.tsx`: `TabletStatus` per bord.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000   # productiebuild: nodig voor de service worker
node tests/offline-api.test.mjs    # dubbel verzenden, status opschonen, conflict met de tafel
node tests/e2e/offline.e2e.mjs     # netwerk uit midden in een leg, herladen, offline bevestigen, admin, conflict
```
