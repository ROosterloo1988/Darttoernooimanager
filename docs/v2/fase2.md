# v2 – Fase 2: koppels

Branch `claude/v2-fase2-koppels`. Migratie: `supabase/migrations/20261224000100_v2_koppels.sql`.
De migratie is alleen additief: bestaande toernooien worden **Enkel** en **Handmatig**.

## Wat is er veranderd

- **Toernooi aanmaken en bewerken.** Een nieuw blok "Soort toernooi" met:
  - **Type:** Enkel (1 tegen 1) of Koppels (2 tegen 2). Het type ligt vast zodra er inschrijvingen zijn.
  - **Modus:** Handmatig of Tablet per bord. "Tablet per bord" wordt vanaf fase 3 actief; tot dan werkt het
    toernooi zoals Handmatig.
  - **Inschrijfgeld bij koppels:** per koppel of per persoon. Bij per persoon betaalt een koppel twee keer het bedrag.
- **Inschrijven als koppel.** Twee spelersnamen en optioneel een teamnaam. Zonder teamnaam wordt het "Jan & Piet".
  - Dit werkt op de openbare inschrijfpagina, bij "Koppel toevoegen", ter plekke op het incheckscherm en bij het
    importeren van een back-up van de offline app ("Jan & Piet" wordt dan gesplitst in twee spelers).
  - Een speler kan in één toernooi maar in één koppel zitten.
- **Status per koppel** (Aangemeld / Betaald / Aanwezig).
  - Op het incheckscherm heeft elke koppeltegel per speler een knop.
  - Het koppel is pas **Aanwezig** als beide spelers zijn ingecheckt; de melding zegt "wacht op de partner".
  - Bij Inschrijvingen kun je ook per speler inchecken.
- **Speler vervangen** (Inschrijvingen → Meer… → Speler vervangen), vóór of tijdens het toernooi.
  - De oude speler blijft bewaard met de tijd tot wanneer hij meedeed.
  - De naam in de wedstrijdtafel, de briefjes en op het publieksscherm wordt meteen bijgewerkt. Dat is een stap
    die je ongedaan kunt maken.
  - Namen corrigeren kan alleen vóór de start; daarna gaat het altijd via "vervangen".
- **Toernooiverloop.** Poules, plaatsing, byes, "zelfde poule pas in de finale", bordtoewijzing en de teller-regel
  werken ongewijzigd: de deelnemer is het koppel. Overal staat de teamnaam of "Jan & Piet".
- **Historie per speler.**
  - Bij afronden krijgt elke speler van een koppel een eigen resultaatregel, ook een vervangen speler.
  - Bij de speler staat met wie hij speelde, plus een filter Alle / Enkel / Koppels.
  - De historie per toernooi toont de koppelnaam met beide spelers.

## Zo test je het

1. Maak een nieuw toernooi en kies **Koppels**, inschrijfgeld € 2,50 **per persoon**. Zet de status op "Inschrijving open".
2. Open de inschrijflink en schrijf een koppel in, met en zonder teamnaam.
3. Ga naar **Inchecken** en tik in een koppeltegel eerst één speler aan (melding "wacht op de partner") en dan de tweede.
4. Voeg ter plekke nog drie koppels toe (betaald: € 5,00 per koppel). Sluit de inschrijving in de **Wedstrijdtafel**.
5. Vervang een speler bij **Inschrijvingen → Meer…**. De wedstrijdtafel en het publieksscherm tonen de nieuwe naam.
6. Speel het toernooi handmatig uit en rond het af. Kijk bij **Spelers** naar beide spelers en bij **Historie** naar het toernooi.

Automatisch:

```bash
npx supabase db reset && node tests/koppels.test.mjs        # 36 controles in de database
node tests/e2e/koppels.e2e.mjs                               # browser, met de app op :3000
```

De regressieset van 0.99 is ongewijzigd groen: alle DB-tests en de e2e-tests van fase 1–6.

## Bewust nog niet in deze fase

- Bordtablets en scoren (fase 3–5). De modus "Tablet per bord" is al te kiezen, maar werkt nu nog als Handmatig.
- De teller bij koppels: de stand bewaart het koppel. Welke speler telt, vraagt de tablet in fase 3.
  Op briefjes staat het koppel.
