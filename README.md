# Darttoernooi – online platform

Online uitbreiding van de offline tablet-app (`offline/`) voor het organiseren van darttoernooien.
Next.js + Supabase (login, Postgres met Row Level Security, realtime, opslag).

| Map | Inhoud |
|---|---|
| `apps/web` | Next.js-webapp (beheer, wedstrijdtafel, inschrijfpagina, publieksscherm) |
| `packages/dartlogica` | Toernooilogica (poules, knock-out, tellers, afdrukken), gelijk aan die van de offline app |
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
- [x] **Fase 3** – wedstrijdtafel met hetzelfde verloop als de offline app: inschrijving sluiten (alleen
  aanwezige spelers), poulevoorstellen, loten, spelers verplaatsen (tikken of slepen), speelvolgorde met tellers,
  eindstanden aantikken, knock-out (winnaars- en verliezersronde) met bordtoewijzing en teller-regel, briefjes,
  alle A4-afdrukken en lege formulieren, ongedaan maken/opnieuw, back-up in het JSON-formaat van de offline app.
  Meerdere tablets tegelijk (live, met versiecontrole). Afronden zet de eindstanden in de historie, inclusief
  het knock-outschema. Zie `docs/fase3/`.
- [x] **Fase 4** – publieksscherm voor tv of beamer: openbare link met moeilijk te raden code (geen login),
  schermvullend en donker, toernooinaam altijd groot bovenaan. Welkom met aantal aanwezigen, poule-indeling,
  poules met bordnummer en welke klaar zijn, knock-out met automatische wissel tussen winnaars- en verliezersronde
  (wisseltijd instelbaar), wedstrijden die nu bezig zijn met bord en teller, wie als volgende aan de beurt is,
  pagina "Nu en straks" per bord, grote schema's automatisch per helft of kwart, winnaars groot in beeld aan het eind.
  Realtime bijgewerkt, met peilen als terugval. In de admin: link, QR-code, instellingen, voorbeeldweergave,
  vaste pagina voor een tweede scherm en een nieuwe link maken. Zie `docs/fase4/`.
- [x] **Fase 5** – sponsoren en logo's: organisatielogo (menu, inschrijfpagina, poster, publieksscherm),
  sponsorbibliotheek per organisator (PNG, JPG, SVG of WebP, naam, website), per toernooi sponsoren kiezen met
  hoofdsponsor (altijd naast de toernooinaam), sponsorbalk onderin (wisselen of schuiven), sponsorscherm
  tussendoor (elke zoveelste wissel, duur instelbaar), thema's en kleur van de toernooinaam. Schermindeling met
  voorbeeld in de admin; kopiëren neemt schermindeling en sponsoren mee. Zie `docs/fase5/`.
- [x] **Fase 6** – offline werken en JSON-uitwisseling: installeerbaar als app (PWA), de wedstrijdtafel blijft werken
  als het internet wegvalt (ook na herladen), wijzigingen wachten op het apparaat en worden opgeslagen zodra er weer
  verbinding is, samen met wat andere tablets intussen deden; echte botsingen worden gemeld. Back-ups zijn
  uitwisselbaar met de offline app in beide richtingen (importeren koppelt de spelers aan je spelerslijst).
  Zie `docs/fase6/`.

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

## Publieksscherm

Elk toernooi heeft een eigen schermlink (`/scherm/<code>`, tab *Publieksscherm*). Open die op de tv of beamer;
inloggen is niet nodig. Met `?pagina=wr`, `?pagina=vr` of `?pagina=nu` blijft een tweede scherm op één pagina staan.
Werkt de link niet meer (bijvoorbeeld omdat hij gedeeld is), maak dan een nieuwe link: het oude scherm stopt direct.

Logo's staan in de openbare opslagbucket `logos`, in een map per organisator; alleen de organisator zelf kan daar
uploaden en verwijderen. Bestanden worden op inhoud gecontroleerd (max. 2 MB); SVG's met scripts of externe
verwijzingen worden geweigerd. Een logo met transparante achtergrond staat het mooist (het scherm toont logo's op
witte tegels).

## Zonder internet in de zaal

Open de wedstrijdtafel op elke tablet één keer terwijl er internet is (of installeer de site als app via
*Toevoegen aan beginscherm*). Valt het internet daarna weg:

- de balk bovenin wordt oranje (*Offline · 2 wijzigingen wachten*); je kunt gewoon doorgaan met uitslagen, tellers,
  borden en poules. Ook ongedaan maken werkt voor stappen die nog niet opgeslagen zijn;
- de wijzigingen staan op het apparaat en blijven bewaard als de pagina herladen wordt of de tablet herstart;
- zodra er weer verbinding is worden ze op volgorde opgeslagen, bovenop wat andere tablets intussen deden.
  Hebben twee tablets hetzelfde gegeven verschillend ingevuld (bijv. een andere winnaar voor dezelfde wedstrijd), dan
  blijft de eerst opgeslagen uitslag staan en krijg je een melding om het te controleren.

Andere pagina's (inschrijvingen, publieksscherm-instellingen) hebben wel internet nodig. Bij uitloggen worden de
bewaarde pagina's en standen van het apparaat gewist (behalve wijzigingen die nog niet opgeslagen konden worden).

**Uitwisselen met de offline app:** *Wedstrijdtafel → Beheer → Back-up exporteren* geeft hetzelfde JSON-bestand als
de offline app; open het daar via *Beheer → Back-up importeren*. Andersom importeer je als organisator een back-up
van de offline app bij *Beheer → Back-up importeren* (ook voordat de inschrijving gesloten is). De spelers worden op
naam gekoppeld aan je spelerslijst (nieuwe namen worden toegevoegd), ingeschreven en aanwezig gezet; het toernooi gaat
verder waar de offline app was. Een import is één stap in de geschiedenis en kan ongedaan gemaakt worden.

## Tests

```bash
npx supabase db reset && node tests/rls.test.mjs          # rechten per rol (36 controles)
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
node tests/dartlogica.test.mjs                             # gedeelde logica stap voor stap gelijk aan de offline app
```

```bash
npx supabase db reset && node tests/stand.test.mjs         # stand: starten, versiebeheer, ongedaan, afronden, rechten
```

```bash
npx supabase db reset && node tests/e2e/fase3.e2e.mjs     # twee tablets spelen een heel toernooi (app moet draaien)
```

```bash
npx supabase db reset && node tests/scherm.test.mjs        # publieksscherm: code, realtime, instellingen, pagina's (76 controles)
```

```bash
npx supabase db reset && node tests/e2e/fase4.e2e.mjs     # tv volgt een heel toernooi live (app moet draaien)
```

```bash
npx supabase db reset && node tests/sponsoren.test.mjs     # logo-opslag, sponsorbibliotheek, keuze per toernooi, rechten (50 controles)
```

```bash
npx supabase db reset && node tests/e2e/fase5.e2e.mjs     # logo's en sponsoren van upload tot tv (app moet draaien)
```

```bash
node tests/sync.test.mjs                                   # verschillen en samenvoegen van offline stappen, back-ups, id's
```

```bash
npx supabase db reset && node tests/import.test.mjs        # back-up importeren: spelers koppelen, rechten, afronden (23 controles)
```

```bash
npx supabase db reset && node tests/e2e/fase6.e2e.mjs     # offline werken, herladen zonder internet, botsing, uitwisselen met de offline app
```

```bash
npm run test:offline                                       # logica van de offline app
```

## Op een eigen server (Docker)

De web-app draait als één container (`apps/web/Dockerfile`, `docker-compose.yml`). Daarnaast is Supabase nodig:
**Supabase Cloud** (regio EU, minste beheer) of **zelf gehost** op dezelfde Docker-host. HTTPS is verplicht
(inloggen, app installeren en offline werken werken alleen via https).

**1. Supabase**

- *Cloud:* maak een project aan (regio Frankfurt). URL, `anon`- en `service_role`-sleutel staan bij Project Settings → API.
- *Zelf gehost:* volg de officiële Docker-handleiding van Supabase (de map `docker` uit de repository `supabase/supabase`).
  Vul in de `.env` daarvan in elk geval eigen waarden in voor `POSTGRES_PASSWORD`, `JWT_SECRET`, `ANON_KEY`,
  `SERVICE_ROLE_KEY` en `DASHBOARD_PASSWORD`, en zet `API_EXTERNAL_URL` en `SUPABASE_PUBLIC_URL` op het openbare
  adres van Supabase (bijv. `https://api.darts.jouwdomein.nl`). Start met `docker compose up -d`; de API luistert op poort 8000.

**2. Database inrichten** (vanaf een checkout van deze repository, met Node 22):

```bash
npm ci
```

```bash
npx supabase db push --db-url "postgresql://GEBRUIKER:WACHTWOORD@HOST:5432/postgres"
```

Bij Supabase Cloud staat de verbindingsstring bij Project Settings → Database (of gebruik `npx supabase link` en
`npx supabase db push`). Zelf gehost is de gebruiker `postgres.<POOLER_TENANT_ID>` met `POSTGRES_PASSWORD`, op de host
van Supabase. Draai `seed.sql` **niet** in productie (dat zijn de demo-accounts). Na een update van de app draai je
hetzelfde commando opnieuw: alleen nieuwe migraties worden uitgevoerd.

**3. Inloggen en e-mail in Supabase**

- Site URL: `https://darts.jouwdomein.nl`; Redirect URLs: `https://darts.jouwdomein.nl/**`
  (zelf gehost: `SITE_URL` en `ADDITIONAL_REDIRECT_URLS`).
- E-mailbevestiging aan (zelf gehost: `ENABLE_EMAIL_AUTOCONFIRM=false`) en een SMTP-server voor de mails van Supabase
  zelf (bevestigen, wachtwoord vergeten). Resend kan dat ook: host `smtp.resend.com`, poort 465, gebruiker `resend`,
  wachtwoord = API-sleutel.

**4. De web-app**

```bash
cp .env.docker.example .env
```

Vul `.env` in (adressen en sleutels uit stap 1, Resend-sleutel) en start:

```bash
docker compose up -d --build
```

De app luistert op `127.0.0.1:3000`. De `NEXT_PUBLIC_`-waarden worden bij het bouwen in de app gezet: na een
wijziging daarvan opnieuw `docker compose up -d --build`.

**5. Reverse proxy met HTTPS.** Gebruik je bestaande proxy (Traefik, Nginx Proxy Manager, Caddy): de site naar poort 3000,
en bij zelf gehoste Supabase het API-adres naar poort 8000 (met websockets, voor de live-updates). Met Caddy:

```
darts.jouwdomein.nl {
  reverse_proxy 127.0.0.1:3000
}
api.darts.jouwdomein.nl {
  reverse_proxy 127.0.0.1:8000
}
```

Draait de proxy zelf in Docker, verwijs dan naar de containernaam in een gedeeld netwerk in plaats van 127.0.0.1.

**6. Eerste beheerder.** Maak via de site een account aan en maak het beheerder (SQL-editor van Supabase Studio):

```sql
update public.profielen set rol = 'beheerder' where email = 'jij@jouwdomein.nl';
```

**Bijwerken:** `git pull`, stap 2 (migraties) en `docker compose up -d --build`.
**Back-up:** maak dagelijks een `pg_dump` van de database (Supabase Cloud doet dat zelf) en bewaar de opslag
(`logos`-bucket) mee bij zelf hosten.

## Naar productie via Vercel (zonder eigen server)

1. Maak een Supabase-project aan (regio EU/Frankfurt) en koppel het: `npx supabase link`, dan `npx supabase db push`.
2. Zet in Supabase bij Authentication de *Site URL* en *Redirect URLs* op het adres van de site, en zet
   e-mailbevestiging aan.
3. Zet de site op Vercel (map `apps/web`) met de omgevingsvariabelen uit `.env.example`.
   `SUPABASE_SERVICE_ROLE_KEY` alleen als servervariabele; die is nodig voor blokkeren, account verwijderen en het versturen
   van mails bij openbare inschrijvingen.
4. Maak bij Resend een domein aan en zet `RESEND_API_KEY` en `MAIL_AFZENDER` (bijv. `Darttoernooi <noreply@jouwdomein.nl>`).
