# Werkafspraken

Het product heet **Flightboard** (tagline "Elke pijl, elk bord, live."). Naam, tagline en omschrijving staan in
`apps/web/lib/merk.ts`; het logo in `apps/web/public/merk/`. De oude naam "darttoernooi" blijft in het back-upformaat
(`app: "darttoernooi"`), in `offline/darttoernooi.html` en in de serverconfiguratie (`sudo darttoernooi`).
"Darttoernooi" als soort evenement (standaardnaam van een nieuw toernooi, poster) blijft ook.

Lees eerst [`ARCHITECTURE.md`](ARCHITECTURE.md). Het plan voor versie 2 staat in [`docs/v2/PLAN.md`](docs/v2/PLAN.md).

## Taal en stijl
- De interface, foutmeldingen, commitberichten en commentaar zijn in het **Nederlands**.
- Code-identifiers zijn Nederlands waar het domein dat is (`toernooi`, `inschrijving`, `beurt`).
- Bestaande Engelse namen uit de offline-logica (`players`, `ko`, `koRefresh`) blijven zoals ze zijn.
- `packages/dartlogica` gebruikt alleen *erasable* TypeScript: geen enums, namespaces of parameter properties.
  Node draait de bestanden direct.

## Niet breken
- **Versie 0.99 (tag `0.99`) is de basis.** De modus "Handmatig" moet exact blijven werken:
  eindstand aantikken, winnaar aantikken en briefjes.
  Draai de regressieset (`tests/e2e/fase1..6`, `afronden-knop`, plus de DB-tests) vóór elke merge.
- Het JSON-formaat van de stand (`v: 1`) blijft uitwisselbaar met `offline/darttoernooi.html`.
  Nieuwe velden zijn **optioneel**. De offline app moet ze kunnen negeren en bewaren.
- Migraties zijn alleen additief en hebben defaults die het oude gedrag geven.
  Gebruik nooit `drop` of `not null` zonder backfill.
  `sudo darttoernooi` voert migraties automatisch uit op de productieserver.

## Gedeelde logica op één plek
- Toernooi-, score-, stand- en statistieklogica staat in `packages/dartlogica`, als pure functies zonder I/O.
- Browser, server (route handlers) en tests gebruiken dezelfde functies.
- Dupliceer niets in SQL of componenten.
- De toernooilogica werkt met een **deelnemer**: een id in `Stand.players`. Dat is een speler of een koppel.

## Database
- Elke tabel heeft RLS.
- Schrijven gaat via `security definer`-functies met `set search_path`.
- Hulpfuncties (`_naam`) krijgen `revoke execute ... from public, anon, authenticated`.
- Tablets hebben geen Supabase-account. Ze werken met een apparaattoken (zie het v2-plan) en mogen
  alleen hun eigen bord bewerken.

## Git
- Werk per fase op een eigen feature-branch (`claude/v2-faseN-…`), met kleine commits.
- Schrijf per fase een korte samenvatting: wat er veranderd is en hoe je het test.
- De productieserver volgt `claude/sharp-babbage-nvx9ee`. Merge daar alleen naartoe na akkoord.

## Lokaal testen (kort)
```bash
npx supabase start && npx supabase db reset     # demo: organisator@demo.nl / darts123
cd apps/web && npx next build && npx next start -p 3000
node tests/e2e/fase3.e2e.mjs                     # enz.
```
Na nieuwe routes: `npx next typegen` als tsc klaagt.

Next.js is versie 16 en wijkt af van oudere versies. Zie `apps/web/AGENTS.md`.
