# v2 – Fase 4: X01 scoren op de tablet (knock-out)

Branch `claude/v2-fase4-scoren` (vanaf fase 3). Migratie: `supabase/migrations/20261226000100_v2_scoren.sql`.
De migratie is alleen additief. Handmatige borden en bestaande toernooien werken precies als in 0.99.

## Wat is er veranderd

- **Staande tablet.** De bordtablet is nu bedoeld voor staand gebruik, net als bij 3k en DartConnect. De
  geïnstalleerde app en **Schermvullend** zetten het scherm staand. Liggend werkt het ook (twee kolommen).
- **Formats per fase** (toernooiformulier, blok "Scoren op de tablet: per fase"). Per fase (poule, knock-out,
  finale) kies je:
  - de startscore: 301, 501 of 701 (standaard de startscore van het toernooi);
  - single of double in;
  - double, master of single out;
  - sets: geen, of best of 3/5/7 sets. De best of van de fase is dan het aantal legs per set.
- **Scoren op de tablet** (knock-out; poules volgen in fase 5):
  1. **Wie begint?** Na de bull-up of een keuze tik je de beginner aan. Daarna wisselt de beginner per leg.
     Bij koppels kies je eerst welke speler telt (zoals in fase 3).
  2. **Koppels:** per leg kies je wie van elk koppel als eerste gooit. De tablet onthoudt de vorige keuze en
     toont de werpvolgorde (A1 → B1 → A2 → B2). Tijdens het scoren staat de naam van wie gooit groot in beeld.
  3. **Score invoeren** per beurt (niet per dart): snelknoppen 0, 26, 41, 45, 60, 81, 85, 100, 140, 180,
     of het numpad met OK. Je ziet vooraf de nieuwe rest, "Bust", "Uit!" of "Kan niet" (bijv. 179).
  4. **Rest per speler/koppel** groot in beeld, met checkout-advies vanaf 170 (bijv. "T20 T20 Bull").
  5. **Darts op dubbel.** Bij elke beurt waarin uitgooien kon, vraagt de tablet hoeveel darts op de dubbel
     gingen (0–3). Bij uitgooien: met hoeveel darts (1/2/3, onmogelijke aantallen grijs) en hoeveel daarvan
     op de dubbel.
  6. **Ongedaan maken** werkt over legs heen (ook vanaf de samenvatting). **Corrigeren:** tik een beurt in het
     scoreblad aan en typ de juiste score. Een correctie die de rest van de wedstrijd onmogelijk maakt, wordt
     geweigerd met uitleg.
  7. **Samenvatting:** winnaar, uitslag, gemiddelde, 180's, hoogste finish en uitgooi-% (bij koppels ook per
     speler), plus de legs. Met **Uitslag bevestigen** gaat de uitslag naar de wedstrijdtafel: de winnaar gaat
     door in de knock-out en de volgende wedstrijd verschijnt vanzelf. In het logboek staat bijv.
     "Bord 1 (tablet): Fay wint 2–0 van Arie"; de tafel kan dat gewoon ongedaan maken.
- **Zonder verbinding** gaat scoren gewoon door. De tablet bewaart alles en verstuurt het zodra er weer verbinding
  is ("Nog niet verzonden" bovenin). Na herladen staat de stand er nog.
- **Wedstrijdtafel past iets aan** terwijl er gescoord wordt (bijv. de wedstrijd verplaatst of handmatig
  afgehandeld): de tablet neemt de stand van de server over en meldt dat.

![Wie begint](fase4/01-wie-begint.png) ![Scoren](fase4/02-scoren.png)
![Dubbelvraag](fase4/03-dubbelvraag.png) ![Uitgegooid](fase4/04-uitgegooid.png)
![Samenvatting](fase4/05-samenvatting.png) ![Koppels: startspelers](fase4/06-koppels-startspelers.png)
![Koppels: scoren](fase4/07-koppels-scoren.png)

## Techniek in het kort

- `packages/dartlogica/src/x01.ts`: alle X01-regels als pure functies (tablet én server).
- Tabellen `wedstrijd_legs` en `beurten` (met `ongedaan`, rest, bust, darts op dubbel, per persoon: basis voor de
  statistiek in fase 7). Kolommen `toernooien.formats` en `wedstrijden.begint`.
- Routes `/api/bord/beurten` (hele lijst, idempotent) en `/api/bord/bevestigen`.
- Zie ARCHITECTURE.md, "Versie 2: scoren op de tablet (fase 4)".

## Bekende beperking

- Wordt een speler van een koppel midden in een wedstrijd vervangen, dan kloppen eerdere beurten niet meer met de
  nieuwe spelers. Rond de wedstrijd dan af aan de wedstrijdtafel.

## Testen

```bash
npx supabase db reset
cd apps/web && npx next build && npx next start -p 3000
node tests/x01.test.mjs          # logica
node tests/scoren-api.test.mjs   # API
node tests/e2e/scoren.e2e.mjs    # staande tablet in de browser (optioneel: map voor screenshots)
```
