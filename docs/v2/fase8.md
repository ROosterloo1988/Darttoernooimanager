# v2 – Fase 8: live meekijken

Branch `claude/v2-fase8-live` (vanaf fase 7). Eén nieuwe, additieve migratie: `20261228000100_v2_live.sql`
(kolommen `live_openbaar` (standaard uit) en `livecode` op `toernooien`, plus functies en triggers).
Handmatige toernooien werken als in 0.99; zonder tablets toont de livepagina alleen poules en schema.

## Wat is er veranderd

- **Livepagina `/live/<code>`** voor telefoons, zonder login:
  - **Borden**: per bord de rest, legs (en sets), wie er gooit (bij koppels ook welke speler), de laatste beurt,
    gemiddelden en 180's. Werkt live bij.
  - **Detail**: tik op een bord voor alle beurten per leg en de cijfers van die wedstrijd.
  - **Poules**, **Schema** (per ronde, met wie er nu op welk bord speelt) en **Statistieken** (ranglijsten over
    bevestigde wedstrijden).
  - LIVE-indicator; zet de organisator live uit of maakt hij een nieuwe link, dan ziet een open pagina meteen
    "niet (meer) beschikbaar".
- **Beheer** (Publieksscherm-tab): sectie "Live meekijken" met aan/uit, de link, een QR-code en "Nieuwe link maken".
  Alleen de organisator kan dit wijzigen.
- **Publieksscherm**: nieuwe pagina **"Live borden"** (aan te zetten bij Schermindeling, staat standaard aan).
  Verschijnt alleen als er op een tablet gespeeld wordt, met de QR-code naar de livepagina als die aan staat.
  Ook als vaste pagina: `…/scherm/<code>?pagina=live`.

![Telefoon: borden](fase8/telefoon-borden.png) ![Telefoon: detail](fase8/telefoon-detail.png)
![Telefoon: schema](fase8/telefoon-schema.png) ![Telefoon: statistieken](fase8/telefoon-statistieken.png)
![Publieksscherm: Live borden](fase8/scherm-live-borden.png)
![Beheer](fase8/beheer-live.png)

## Hoe het verkeer laag blijft

- Een kijker haalt één keer alles op (`live_ophalen`) en krijgt daarna alleen kleine berichten via realtime.
- **Per beurt**: de server berekent de korte stand van dat bord (±0,9 kB) en stuurt die **hooguit één keer per
  seconde per wedstrijd** (de eerste meteen, daarna één bericht met de laatste stand). Kijkers vragen de database
  dan niets.
- **Bij een statuswijziging** (wedstrijd begint, uitgespeeld, bevestigd, nieuwe stand) komt een seintje; kijkers
  halen dan opnieuw op, verspreid over 0,3–2,5 seconden.
- Terugval: elke minuut ophalen, en bij terugkomen in beeld of na herverbinden.

## Belastingtest (gesimuleerd)

`node tests/live-belasting.mjs`: 16 borden met een tablet die elke 0,4 s een beurt opslaat (±25× sneller dan
echt), en 300 kijkers met elk een eigen realtime-verbinding, 30 seconden lang. Resultaat (lokaal):

| Meting | Uitkomst |
|---|---|
| Kijkers verbonden | 300/300 in 4,6 s |
| Beurten opgeslagen | 1141 (38 per seconde), tablet-API p50 26 ms, p95 55 ms, geen fouten |
| Berichten per bord per seconde (per kijker) | gemiddeld 0,98 (zonder bundelen 2,38) |
| Afgeleverd aan kijkers | 141.600 berichten (4720 per seconde) |
| Vertraging opslaan → kijker | p50 221 ms, p95 413 ms, max 873 ms |
| Eindstand | 300/300 kijkers hebben van alle 16 borden de juiste stand |
| Opnieuw ophalen | alleen bij statuswijzigingen (23×), niet per beurt (1141×) |

**Belangrijk:** Supabase Realtime laat standaard maar **200 verbindingen** toe. Met de standaardlimieten
kwamen 200 van de 300 kijkers binnen; de rest kreeg `CHANNEL_ERROR`. Daarom zet
`deploy/docker-compose.server.yml` op de server `TENANT_MAX_CONCURRENT_USERS=2000` (en ruimere limieten voor
berichten en aanmeldingen). `sudo darttoernooi` neemt dat over bij de volgende update; realtime wordt dan
opnieuw gestart. Andere waarden: zet `DT_RT_VERBINDINGEN` enz. in `/opt/darttoernooi/supabase/.env`.

Lokaal (Supabase CLI) kan dat niet via de configuratie. Voor de belastingtest is de realtime-container opnieuw
gestart met dezelfde instellingen plus de vier `TENANT_MAX_*`-variabelen; `npx supabase stop && npx supabase start`
zet alles weer terug.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/live.test.mjs              # logica: korte stand, berichten verwerken, bundelen
node tests/live-api.test.mjs          # aan/uit, nieuwe code, anoniem lezen, realtime-berichten, beveiliging
node tests/e2e/live.e2e.mjs           # telefoon, detail, tabs, publieksscherm, uitzetten (optioneel: map voor screenshots)
KIJKERS=300 BORDEN=16 DUUR=30 node tests/live-belasting.mjs   # na het verhogen van de realtime-limieten
```
