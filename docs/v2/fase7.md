# v2 – Fase 7: statistieken

Branch `claude/v2-fase7-statistieken` (vanaf fase 6). Eén nieuwe, additieve migratie:
`20261227000100_v2_statistieken.sql` (tabel `wedstrijd_statistieken`). Handmatige toernooien werken als in 0.99.

## Wat is er veranderd

- **Per wedstrijd, per speler en per team** (uit de beurten van de tablet):
  - gemiddelde (3 darts) en first 9;
  - 180, 140+ (140–179) en 100+ (100–139);
  - hoogste finish;
  - checkout-% (uitgegooid / darts op dubbel, met de aantallen erbij);
  - kortste leg (bij koppels per team).
- **Tab "Statistieken" per toernooi** (alleen als er met tablets gespeeld wordt):
  - ranglijsten (gemiddelde, first 9, 180's, hoogste finish, checkout-%, kortste leg);
  - een tabel met alle spelers;
  - bij koppels ook teams;
  - per wedstrijd uit te klappen.
- **Historie per speler** (Spelers → naam):
  - statistieken per toernooi en in totaal;
  - met hetzelfde filter Alle / Enkel / Koppels;
  - in de resultatenlijst een kolom "Gem.".
- **Handmatig gespeeld** heeft geen statistieken. Er staat dan "geen statistieken (handmatig gespeeld)", nooit
  nullen. Wie nooit op een dubbel gooide, krijgt "–" als checkout-% en geen 0%.
- De cijfers worden bij elke opgeslagen beurt bijgewerkt (ook na ongedaan maken of corrigeren), maar tellen pas
  mee in ranglijsten en historie als de uitslag bevestigd is.

![Toernooistatistieken](fase7/01-toernooi-statistieken.png)
![Koppels: teams en spelers](fase7/02-koppels-statistieken.png)
![Historie per speler](fase7/03-speler-statistieken.png) ![Handmatig gespeeld](fase7/04-speler-handmatig.png)

## Techniek in het kort

- `packages/dartlogica/src/statistieken.ts`: `wedstrijdRegels`, `totaal`, `ranglijst`, `statTekst`.
- `lib/bord/server.ts`: na een geslaagde beurtenlijst `bord_api_statistieken` (vervangt de regels van die wedstrijd).
- `lib/statistieken.ts`: lezen voor de pagina's; bevestigde wedstrijden zonder regels (bijv. van vóór de migratie)
  worden uit de beurten nagerekend en opgeslagen (`statistieken_aanvullen`, alleen de server).
- RLS: lezen voor eigenaar en medewerkers van het toernooi; schrijven alleen via `security definer`-functies.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/wedstrijdstatistieken.test.mjs   # logica: enkel, bust, koppels, ranglijsten
node tests/statistieken-api.test.mjs        # opslaan per beurt, ongedaan, alleen bevestigd, RLS
node tests/e2e/statistieken.e2e.mjs         # pagina's (optioneel: map voor screenshots)
```
