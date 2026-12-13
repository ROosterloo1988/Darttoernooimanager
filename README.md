# Darttoernooi – online platform

Online uitbreiding van de offline tablet-app (`offline/`) voor het organiseren van darttoernooien.
Next.js + Supabase (login, Postgres met Row Level Security, realtime, opslag).

| Map | Inhoud |
|---|---|
| `apps/web` | Next.js-webapp (beheer, wedstrijdtafel, inschrijfpagina, publieksscherm) |
| `supabase/` | Databasemigraties, demo-gegevens (`seed.sql`) en lokale configuratie |
| `tests/` | Rechtentest (RLS) en end-to-endtests in de browser |
| `offline/` | De bestaande offline app (één HTML-bestand) met eigen tests |
| `docs/` | Schermafbeeldingen per fase |

## Status per fase

- [x] **Fase 1** – accounts (registreren, inloggen, wachtwoord vergeten), rollen (beheerder, organisator,
  medewerker per toernooi via uitnodigingslink), toernooien aanmaken/bewerken/kopiëren/verwijderen,
  dashboard (lopend/komend/afgelopen), historie per toernooi, spelersoverzicht over meerdere toernooien,
  speler verwijderen (AVG), platformbeheer (accounts blokkeren)
- [x] **Fase 2** – openbare inschrijfpagina (link, QR-code, printbare poster), bevestigingsmail met afmeldlink,
  statussen aangemeld → betaald → aanwezig, afgemeld en wachtlijst met automatisch doorschuiven (met mail),
  lijst met filters, zoeken, tellingen en CSV-export, inchecken op de tablet (live bijgewerkt tussen apparaten),
  ter plekke toevoegen, handmatige betalingen (contant, Tikkie, pin; voorbereid op Mollie), AVG: contactgegevens
  wissen na afloop. Zie `docs/fase2/`.
- [ ] Fase 3 – toernooiverloop (poules, knock-out, tellers, briefjes)
- [ ] Fase 4 – publieksscherm
- [ ] Fase 5 – sponsoren en logo's
- [ ] Fase 6 – offline-modus met synchronisatie, JSON-uitwisseling met de offline app

## Lokaal starten

Vereist: Node 20+, Docker.

```bash
npm install
```

```bash
npx supabase start
```

```bash
npx supabase db reset
```

Zet in `apps/web/.env.local` de waarden uit `npx supabase status` (zie `apps/web/.env.example`), en start de app:

```bash
npm run dev
```

Open http://localhost:3000. Demo-accounts (wachtwoord `darts123`): `organisator@demo.nl`,
`medewerker@demo.nl`, `bullseye@demo.nl` (tweede organisator) en `beheerder@demo.nl`.
Alle mails (accountbevestiging, wachtwoord vergeten, inschrijfbevestiging, wachtlijst, uitnodigingen) zijn lokaal
te zien in Mailpit: http://127.0.0.1:54324. Met `RESEND_API_KEY` en `MAIL_AFZENDER` gaan ze via Resend.

## Rollen en rechten

Rechten worden in de database afgedwongen (RLS), niet alleen in de interface:

- **Organisator**: ziet en beheert alleen zijn eigen toernooien, spelers en resultaten.
- **Medewerker**: per toernooi uitgenodigd (link met e-mailadres); mag het toernooi bekijken en bedienen,
  maar niets wijzigen aan de instellingen of verwijderen.
- **Beheerder**: ziet alle accounts en kan ze blokkeren. Een account wordt beheerder met:
  `update profielen set rol = 'beheerder' where email = '…';`

## Tests

```bash
npx supabase db reset && node tests/rls.test.mjs          # rechten per rol (35 controles)
```

```bash
npx supabase db reset && node tests/e2e/fase1.e2e.mjs     # klikt fase 1 door in Chromium (app moet draaien)
```

```bash
npx supabase db reset && node tests/inschrijvingen.test.mjs  # inschrijven, wachtlijst, betalen, rechten (38 controles)
```

```bash
npx supabase db reset && node tests/e2e/fase2.e2e.mjs     # klikt fase 2 door in Chromium (app moet draaien)
```

```bash
npm run test:offline                                       # logica van de offline app
```

## Naar productie

1. Maak een Supabase-project aan (regio EU/Frankfurt) en koppel het: `npx supabase link`, dan `npx supabase db push`.
2. Zet in Supabase bij Authentication de *Site URL* en *Redirect URLs* op het adres van de site, en zet
   e-mailbevestiging aan.
3. Zet de site op Vercel (map `apps/web`) met de omgevingsvariabelen uit `.env.example`.
   `SUPABASE_SERVICE_ROLE_KEY` alleen als servervariabele; die is nodig voor blokkeren, account verwijderen en het versturen
   van mails bij openbare inschrijvingen.
4. Maak bij Resend een domein aan en zet `RESEND_API_KEY` en `MAIL_AFZENDER` (bijv. `Darttoernooi <noreply@jouwdomein.nl>`).
