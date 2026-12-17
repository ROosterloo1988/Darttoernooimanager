# Fase 12: doorgang per poulegrootte en de winnaarsronde aanvullen

Twee nieuwe, optionele doorgangsregels. Zonder die regels werkt alles precies als voorheen (en als de offline app).

## Per poulegrootte

Laat bij grotere poules meer spelers doorgaan, bijvoorbeeld een poule van 5: plaats 1 t/m 3; een poule van 4:
plaats 1 t/m 2 (zoals de standaard). In te stellen in het toernooiformulier (Doorgangsregels → "Per poulegrootte en
aanvullen") en aan de wedstrijdtafel (bij de indeling en bij Knock-out). De verliezersronde krijgt de plaatsen erna.

## Winnaarsronde aanvullen

Past het aantal niet precies in 4/8/16/32, dan wordt de winnaarsronde aangevuld met de **beste volgende nummers** in
plaats van vrijlotingen. Bijvoorbeeld 6 poules van 4 en 2 door: 12 spelers, aangevuld tot 16 met de 4 beste
nummers 3.

- Eerst iedereen die net niet door was (nummer 3 bij 2 door). Passen die allemaal, dan daarna de nummers 4, enz.
- Past een groep maar deels, dan bepaalt de **poule-uitslag** wie erin komt: winstpercentage, legsaldo per
  wedstrijd, gemiddelde (alleen als alle poules met uitslagen op de tablet gespeeld zijn).
- **Zonder uitslagen** (Handmatig: eindstand aangetikt) of bij een gelijke stand op de grens **kiest de
  wedstrijdtafel**: bij Knock-out staat een lijst "Kies 4 van deze 6 spelers". Het schema kan pas gemaakt worden
  als er gekozen is; de keuze blijft te wijzigen tot dan.
- Wie aangevuld is, gaat niet naar de verliezersronde.
- Het publieksscherm toont bij de poules WR/VR per speler, met "?" voor wie nog gekozen moet worden.

![Aanvullen: de tafel kiest](fase12/01-aanvullen-kiezen.png)

## Opslag

- `toernooien.doorgang.per_grootte` (bijv. `{"5":3}`) en `doorgang.aanvullen` (optioneel).
- Migratie `20261231000100_v2_doorgang_per_grootte.sql`: `toernooi_starten` neemt ze mee als
  `settings.doorPerGrootte` en `settings.aanvullen`. De keuze van de tafel staat in `settings.aanvulKeuze`.
  Alle drie optioneel; de offline app negeert ze en bewaart ze.
- Logica: `wVoor`, `doorgangAantallen` en `doorgang` in `packages/dartlogica/src/index.ts`; `koGenerate`
  gebruikt `doorgang`. De voorstellen voor de poule-indeling rekenen met dezelfde regels.

## Testen

```bash
node tests/knockout.test.mjs           # 48 controles, waarvan 17 nieuw
node tests/e2e/doorgang.e2e.mjs        # 18 controles
```
