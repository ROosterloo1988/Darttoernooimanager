-- CONCEPT-migratie voor versie 2 (nog NIET in supabase/migrations: wordt pas na akkoord per fase ingevoerd).
-- Alleen additief: nieuwe kolommen met defaults die het gedrag van 0.99 geven, en nieuwe tabellen.
-- Bestaande toernooien worden: type 'enkel', modus 'handmatig'. Historie (toernooi_resultaten) blijft geldig.
-- Getest met: begin; \i docs/v2/datamodel.sql; (controles); rollback;  op de seed-database.

-- ============ 1. TOERNOOI-INSTELLINGEN ============
alter table public.toernooien
  add column type text not null default 'enkel' constraint toernooien_type_geldig check (type in ('enkel', 'koppels')),
  add column modus text not null default 'handmatig' constraint toernooien_modus_geldig check (modus in ('handmatig', 'tablet')),
  -- Formats per fase. Leeg = afgeleid van speelformat (startscore, best of), single in / double out, geen sets.
  -- {"poule": {"start":501,"in":"single","uit":"double","legs":3,"sets":null}, "ko": {...}, "finale": {...}}
  -- in: single|double · uit: double|master|single · legs = best of (oneven) · sets = best of sets of null
  add column formats jsonb not null default '{}' constraint toernooien_formats_object check (jsonb_typeof(formats) = 'object'),
  -- Tiebreakers voor de automatische poulestand, na 'punten' (gewonnen wedstrijden), in deze volgorde.
  add column tiebreakers text[] not null default array['legsaldo', 'onderling', 'gemiddelde']
    constraint toernooien_tiebreakers_geldig check (tiebreakers <@ array['legsaldo', 'onderling', 'gemiddelde', 'legs_voor']),
  -- Inschrijfgeld geldt per deelnemer (speler of koppel) of, bij koppels, per persoon.
  add column inschrijfgeld_per text not null default 'deelnemer' constraint toernooien_inschrijfgeld_per check (inschrijfgeld_per in ('deelnemer', 'persoon')),
  add column live_openbaar boolean not null default false,
  add column livecode text unique;   -- korte openbare code voor /live/<code>, gevuld bij aanzetten

-- ============ 2. KOPPELS ============
-- Een inschrijving is één deelnemer. Bij enkel: persoon_id (zoals nu). Bij koppels: persoon_id = speler 1 (blijft
-- verplicht en uniek, zodat alle bestaande code blijft werken) en de twee spelers staan in inschrijving_leden.
alter table public.inschrijvingen
  add column team_naam text constraint inschrijvingen_team_naam_lengte check (team_naam is null or char_length(team_naam) between 1 and 60);

create table public.inschrijving_leden (
  id uuid primary key default gen_random_uuid(),
  inschrijving_id uuid not null references public.inschrijvingen (id) on delete cascade,
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,   -- voor de unieke index
  persoon_id uuid not null references public.personen (id) on delete cascade,
  positie smallint not null check (positie in (1, 2)),
  aanwezig_op timestamptz,
  actief_vanaf timestamptz not null default now(),
  actief_tot timestamptz,                    -- gezet bij vervangen; de rij blijft voor de historie
  vervangen_door uuid references public.inschrijving_leden (id) on delete set null,
  check (actief_tot is null or actief_tot >= actief_vanaf)
);
-- per koppel per positie één actieve speler; een persoon speelt in één toernooi in hooguit één koppel
create unique index inschrijving_leden_positie on public.inschrijving_leden (inschrijving_id, positie) where actief_tot is null;
create unique index inschrijving_leden_persoon on public.inschrijving_leden (toernooi_id, persoon_id) where actief_tot is null;
create index inschrijving_leden_persoon_idx on public.inschrijving_leden (persoon_id);

-- Historie per persoon blijft de basis; bij koppels krijgt elke speler een rij met dezelfde plek.
alter table public.toernooi_resultaten
  add column inschrijving_id uuid references public.inschrijvingen (id) on delete set null,
  add column team_naam text;

-- ============ 3. BORDEN EN TABLETS ============
create table public.toernooi_borden (
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  nummer int not null check (nummer between 1 and 64),
  modus text not null check (modus in ('tablet', 'handmatig')),   -- per bord terug te zetten naar handmatig
  primary key (toernooi_id, nummer)
);

create table public.bord_apparaten (
  id uuid primary key default gen_random_uuid(),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  bord int,                                   -- null = gekoppeld aan het toernooi maar (nog) geen bord
  naam text not null default 'Tablet',
  token_hash text not null unique,            -- sha256 van het apparaattoken; het token zelf staat alleen op de tablet
  kanaal text not null unique default replace(gen_random_uuid()::text, '-', ''),   -- privé broadcast-kanaal
  gekoppeld_op timestamptz not null default now(),
  ontkoppeld_op timestamptz,
  laatst_gezien timestamptz,
  status jsonb not null default '{}'          -- {online, wachtrij, wedstrijd, stand} zoals de tablet die meldt
);
create unique index bord_apparaten_bord on public.bord_apparaten (toernooi_id, bord) where ontkoppeld_op is null and bord is not null;

create table public.bord_koppelcodes (
  code text primary key check (code ~ '^[0-9]{6}$'),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  bord int not null,
  aangemaakt_door uuid references public.profielen (id) on delete set null,
  verloopt_op timestamptz not null default now() + interval '10 minutes',
  gebruikt_op timestamptz
);

-- ============ 4. WEDSTRIJDEN, LEGS EN BEURTEN (alleen tabletmodus) ============
-- Een wedstrijd hoort bij een wedstrijd in de stand: 'W:1:0', 'L:0:3', 'W:T' (knock-out) of 'P:<poule>:<nr>' (poule,
-- nr volgens poolSchedule). Handmatige wedstrijden krijgen geen rij (dus ook geen statistieken).
create table public.wedstrijden (
  id uuid primary key default gen_random_uuid(),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  sleutel text not null,
  bord int,
  deelnemer_a text not null,                  -- id uit stand.players (persoon_id bij enkel, inschrijving_id bij koppels)
  deelnemer_b text not null,
  format jsonb not null,                      -- vastgelegd bij aanmaken: {start, in, uit, legs, sets}
  teller_deelnemer text,
  teller_persoon uuid references public.personen (id) on delete set null,
  status text not null default 'klaar' check (status in ('klaar', 'bezig', 'uitgespeeld', 'bevestigd', 'geannuleerd')),
  winnaar text,
  legs_a smallint not null default 0, legs_b smallint not null default 0,
  sets_a smallint not null default 0, sets_b smallint not null default 0,
  apparaat_id uuid references public.bord_apparaten (id) on delete set null,
  versie int not null default 1,              -- elke wijziging door de server/admin verhoogt dit (conflictdetectie)
  aangemaakt_op timestamptz not null default now(),
  gestart_op timestamptz, uitgespeeld_op timestamptz, bevestigd_op timestamptz,
  gecorrigeerd_door uuid references public.profielen (id) on delete set null,
  check (winnaar is null or winnaar in (deelnemer_a, deelnemer_b))
);
create unique index wedstrijden_sleutel on public.wedstrijden (toernooi_id, sleutel) where status <> 'geannuleerd';
create index wedstrijden_bord_idx on public.wedstrijden (toernooi_id, bord, status);

-- Wie er per deelnemer echt gespeeld heeft (ook na vervangen binnen een koppel).
create table public.wedstrijd_spelers (
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  deelnemer text not null,
  persoon_id uuid not null references public.personen (id) on delete cascade,
  primary key (wedstrijd_id, persoon_id)
);

create table public.wedstrijd_legs (
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  set_nr smallint not null default 1,
  leg_nr smallint not null,
  begint text not null,                       -- deelnemer die begint (na bull-up/keuze, daarna wisselend)
  startspelers jsonb not null default '{}',   -- koppels: {deelnemer: persoon_id} wie van het koppel begint
  winnaar text,                               -- afgeleid uit de beurten (herberekend)
  darts smallint,                             -- darts van de winnaar (bij koppels: beide spelers samen)
  primary key (wedstrijd_id, set_nr, leg_nr)
);

create table public.beurten (
  id uuid primary key,                        -- door de tablet gemaakt: opnieuw versturen is veilig (idempotent)
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  set_nr smallint not null default 1,
  leg_nr smallint not null,
  volgnr smallint not null,                   -- beurt binnen de leg (0, 1, 2, ...)
  deelnemer text not null,
  persoon_id uuid not null references public.personen (id) on delete cascade,   -- wie gooide
  score smallint not null check (score between 0 and 180),
  rest_voor smallint not null,                -- afgeleid, door de server herberekend
  bust boolean not null default false,
  uitgegooid boolean not null default false,
  darts smallint not null default 3 check (darts between 1 and 3),   -- < 3 alleen bij uitgooien
  darts_op_dubbel smallint check (darts_op_dubbel between 0 and 3),
  ongedaan boolean not null default false,    -- ongedaan gemaakt (blijft bewaard voor sync en controle)
  revisie smallint not null default 1,        -- verhoogd bij een correctie achteraf
  apparaat_id uuid references public.bord_apparaten (id) on delete set null,
  ingevoerd_op timestamptz not null,          -- klok van de tablet
  ontvangen_op timestamptz not null default now()
);
create unique index beurten_plek on public.beurten (wedstrijd_id, set_nr, leg_nr, volgnr) where not ongedaan;
create index beurten_persoon_idx on public.beurten (persoon_id);

-- ============ 5. STATISTIEKEN (afgeleid uit beurten, herberekend bij bevestigen of corrigeren) ============
create table public.wedstrijd_statistieken (
  id bigint generated always as identity primary key,
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  deelnemer text not null,
  persoon_id uuid references public.personen (id) on delete cascade,   -- null = rij voor het hele team/deelnemer
  punten int not null default 0, darts int not null default 0,           -- 3-dartgemiddelde = punten / darts * 3
  first9_punten int not null default 0, first9_darts int not null default 0,
  n180 int not null default 0, n140 int not null default 0, n100 int not null default 0,   -- 140-179, 100-139
  hoogste_finish int, checkouts int not null default 0, darts_op_dubbel int not null default 0,
  kortste_leg int,                            -- darts; bij koppels alleen op de teamrij
  legs_gewonnen int not null default 0
);
create unique index wedstrijd_statistieken_uniek on public.wedstrijd_statistieken
  (wedstrijd_id, deelnemer, coalesce(persoon_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index wedstrijd_statistieken_persoon_idx on public.wedstrijd_statistieken (persoon_id);

-- ============ 6. RLS ============
alter table public.inschrijving_leden enable row level security;
alter table public.toernooi_borden enable row level security;
alter table public.bord_apparaten enable row level security;
alter table public.bord_koppelcodes enable row level security;
alter table public.wedstrijden enable row level security;
alter table public.wedstrijd_spelers enable row level security;
alter table public.wedstrijd_legs enable row level security;
alter table public.beurten enable row level security;
alter table public.wedstrijd_statistieken enable row level security;
-- Lezen voor wie het toernooi mag bedienen; schrijven alleen via functies/route handlers (geen schrijfpolicies).
create policy "leden lezen" on public.inschrijving_leden for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "borden lezen" on public.toernooi_borden for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "apparaten lezen" on public.bord_apparaten for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "wedstrijden lezen" on public.wedstrijden for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "wedstrijdspelers lezen" on public.wedstrijd_spelers for select to authenticated
  using (exists (select 1 from public.wedstrijden w where w.id = wedstrijd_id and public.mag_bedienen(w.toernooi_id)));
create policy "legs lezen" on public.wedstrijd_legs for select to authenticated
  using (exists (select 1 from public.wedstrijden w where w.id = wedstrijd_id and public.mag_bedienen(w.toernooi_id)));
create policy "beurten lezen" on public.beurten for select to authenticated
  using (exists (select 1 from public.wedstrijden w where w.id = wedstrijd_id and public.mag_bedienen(w.toernooi_id)));
create policy "statistieken lezen" on public.wedstrijd_statistieken for select to authenticated using (public.mag_bedienen(toernooi_id));
-- (bord_koppelcodes: geen policies, alleen via functies.)
