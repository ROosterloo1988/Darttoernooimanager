# v2 – Fase 5: poules scoren op de tablet

Branch `claude/v2-fase5-poules` (vanaf fase 4). Geen nieuwe migratie: de uitslagen staan in de toernooistand,
als **optionele** velden. De offline app negeert en bewaart ze. Handmatige borden en bestaande toernooien werken
precies als in 0.99.

## Wat is er veranderd

- **De tablet speelt de poule af** in de volgorde van het poule-schema (dezelfde volgorde en tellers als op de
  briefjes). Per wedstrijd zie je "Poule A · wedstrijd 3 van 6" en scoor je zoals in de knock-out (fase 4), met
  het format van de poulefase.
- **Uitslag bevestigen** zet de uitslag in de poule. De volgende poulewedstrijd verschijnt vanzelf op de tablet.
  In het logboek staat bijv. "Bord 1 (tablet, poule A): Ellen wint 2–0 van Anouk". De wedstrijdtafel kan dat
  gewoon ongedaan maken; de wedstrijd staat dan weer op de tablet om opnieuw te bevestigen.
- **Na de laatste wedstrijd** toont de tablet het schema met alle uitslagen en de poulestand.
- **Automatische eindstand.** Zijn alle wedstrijden van een poule bevestigd, dan berekent het systeem de eindstand:
  1. punten = gewonnen wedstrijden;
  2. bij gelijke punten de tiebreakers, standaard: legsaldo, onderling resultaat, gemiddelde, meeste gewonnen legs.
  De volgorde stel je in aan de wedstrijdtafel (Eindstanden → "Bij gelijke punten beslist").
  Blijven spelers ook daarna gelijk, dan meldt de tafel dat en tik je de eindstand zelf aan.
- **Handmatig gaat altijd voor.** Tik je aan de tafel een plek aan (of wis je de eindstand), dan is de eindstand
  "handmatig" en verandert het systeem hem niet meer. Met **Automatische stand gebruiken** ga je terug.
- **Wedstrijdtafel:** per poule een tabel met W, V, legsaldo en gemiddelde, met "automatisch" of "handmatig".
  In de speelvolgorde staan de uitslagen erbij.
- **Tablet en verbinden:** de tablet haalt zijn bord ook op zodra de live-verbinding staat. Een wijziging van vlak
  daarvoor wordt zo niet meer gemist.

![Wie begint](fase5/01-poule-wie-begint.png) ![Scoren](fase5/02-poule-scoren.png)
![Poule klaar](fase5/03-poule-klaar.png) ![Eindstand aan de tafel](fase5/04-tafel-eindstand.png)

## Techniek in het kort

- `packages/dartlogica/src/poulestand.ts`: `pouleWedstrijden`, `pouleStand` (met tiebreakers),
  `pouleUitslagZetten`, `pouleAutoStand`, `tiebreakersZetten`. Pure functies voor tafel, server en tests.
- Stand (JSON v1, alleen optionele velden): `pools[i].uitslagen` (per wedstrijdnummer: a, b, winnaar, legs, sets,
  punten en darts), `pools[i].rankingBron` (`auto`/`handmatig`) en `settings.tiebreakers`.
- `bordWeergave` geeft in de poulefase `huidig`: de eerste poulewedstrijd zonder uitslag (sleutel `P:<poule>:<nr>`).
  De server zet die klaar zoals een knock-outwedstrijd. `/api/bord/bevestigen` kiest op de sleutel tussen
  `koSetWinner` en `pouleUitslagZetten`.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/poulestand.test.mjs    # logica (stand, tiebreakers, handmatig)
node tests/poules-api.test.mjs    # API: een hele poule via de tablet, ongedaan maken, door naar de knock-out
node tests/e2e/poules.e2e.mjs     # staande tablet + eindstand aan de wedstrijdtafel (optioneel: map voor screenshots)
```
