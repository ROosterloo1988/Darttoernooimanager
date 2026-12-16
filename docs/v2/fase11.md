# Fase 11: eerlijke vrijlotingen

## Wat er veranderd is

Past het aantal spelers in de knock-out niet precies (bijvoorbeeld 12 in een schema van 16), dan krijgen sommige
spelers een vrijloting. De regels waren al:

1. spelers uit dezelfde poule in verschillende delen van het schema (harde eis);
2. vrijlotingen naar de best geplaatsten: een poulewinnaar eerder dan een nummer 2;
3. poulewinnaars niet tegen elkaar in ronde 1 en goed verspreid.

Binnen dezelfde plek besliste tot nu toe het lot. Bij 6 poulewinnaars en 4 vrijlotingen was het dus toeval welke
4 winnaars vrij waren.

**Nieuw:** zijn alle poules volledig met uitslagen gespeeld (scoren op de tablet), dan gaan de vrijlotingen bij
dezelfde plek naar de beste poule-uitslag. Poules kunnen verschillend groot zijn, dus per gespeelde wedstrijd:

1. winstpercentage;
2. legsaldo per wedstrijd;
3. gemiddelde;
4. gewonnen legs per wedstrijd.

Alleen bij een volledig gelijke uitslag beslist het lot. De harde eis (zelfde poule uit elkaar) gaat altijd voor.
"Opnieuw indelen" volgt dezelfde regels. De rest van het schema blijft geloot.

## Wat hetzelfde blijft

- **Handmatig** (eindstand aantikken) en poules waarvan niet alle uitslagen bekend zijn: het lot, precies als
  in 0.99. De offline app heeft geen uitslagen per wedstrijd en werkt dus ook zoals altijd.
- Het JSON-formaat van de stand verandert niet. Er is geen migratie.

## Code

- `deelnemerSterkte(pools)` in `packages/dartlogica/src/poulestand.ts`: rang per deelnemer, of `null`.
- `buildBracket(ents, rnd, budget, sterkte?)` in `index.ts`: een extra kostenterm (onder "beste plek krijgt de
  vrijloting", boven de verspreiding). `koGenerate` en `koRebuild` geven de sterkte mee.

## Testen

```bash
node tests/knockout.test.mjs     # 31 controles, waarvan 7 nieuw
```

Zonder de nieuwe regel kreeg in de test 0 van de 12 seeds de vrijlotingen bij de juiste winnaars; met de regel 12/12.

---

# Uitgooien zoals DartConnect

De tablet vroeg na elke beurt waarop uitgooien kon (bijvoorbeeld 26 gegooid op 115) "hoeveel darts op de dubbel?".
Dat was voorbarig en hield het spel op. Nu:

- **Gewone beurt:** nooit een vraag.
- **Uitgegooid:** "Met hoeveel darts?" (1, 2 of 3), alleen als minder dan 3 darts kan. Kan het alleen met 3 darts
  (bijvoorbeeld 121), dan is er geen vraag.
- Het **uitgooipercentage** staat niet meer in de schermen (statistieken, livepagina, samenvatting op de tablet).
  Oude beurten met darts op de dubbel blijven gewoon leesbaar; het veld is optioneel.

Test: `scoren.e2e` (52), `poules.e2e`, `offline.e2e`.

# Meekijken als scorebord

Tik je op de livepagina op een bord, dan opent een scorebord over het hele scherm, zoals in de zaal:

- per speler de rest heel groot, de legs (en sets), het gemiddelde en het aantal darts;
- wie gooit, staat groen omlijnd met ▶ (bij koppels ook de naam van wie gooit), met het uitgooiadvies;
- de laatste beurt groot in beeld, de beurten van de lopende leg, de statistieken en de eerdere legs (ingeklapt).

![Scorebord op de telefoon](fase11/01-scorebord.png)

Test: `live.e2e` (42).
