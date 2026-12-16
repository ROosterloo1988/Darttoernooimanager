-- v2 fase 7: statistieken per gescoorde wedstrijd, per speler en per team.
-- Alleen additief. De getallen rekent de server uit met @dart/logica/statistieken (uit de beurten) en schrijft
-- ze na elke opgeslagen beurtenlijst weg; zo volgen ze correcties vanzelf. Ranglijsten en historie tellen alleen
-- bevestigde wedstrijden. Handmatig gespeelde wedstrijden hebben geen rijen ("geen statistieken").

create table public.wedstrijd_statistieken (
  id bigint generated always as identity primary key,
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  deelnemer text not null,
  persoon_id uuid references public.personen (id) on delete cascade,   -- null = teamregel van een koppel
  punten int not null default 0, darts int not null default 0,           -- 3-dartgemiddelde = punten / darts * 3
  first9_punten int not null default 0, first9_darts int not null default 0,
  n180 int not null default 0, n140 int not null default 0, n100 int not null default 0,   -- 140-179, 100-139
  hoogste_finish int, checkouts int not null default 0, darts_op_dubbel int not null default 0,
  kortste_leg int,                            -- darts; bij koppels alleen op de teamregel
  legs_gewonnen int not null default 0,
  bijgewerkt_op timestamptz not null default now()
);
create unique index wedstrijd_statistieken_uniek on public.wedstrijd_statistieken
  (wedstrijd_id, deelnemer, coalesce(persoon_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index wedstrijd_statistieken_toernooi_idx on public.wedstrijd_statistieken (toernooi_id);
create index wedstrijd_statistieken_persoon_idx on public.wedstrijd_statistieken (persoon_id);

alter table public.wedstrijd_statistieken enable row level security;
-- lezen zoals de resultaten: eigenaar en medewerkers van het toernooi; schrijven alleen via de functie hieronder
create policy "statistieken lezen" on public.wedstrijd_statistieken for select to authenticated
  using (public.mag_bedienen(toernooi_id));

/* Statistieken van een wedstrijd vervangen (door de server, namens de tablet van dat bord). */
create function public.bord_api_statistieken(p_token_hash text, p_wedstrijd uuid, p_regels jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden;
begin
  a := public._bord_apparaat(p_token_hash);
  w := public._bord_wedstrijd(a, p_wedstrijd);
  perform public._statistieken_zetten(w, p_regels);
end $$;

/* Hulpfunctie: regels (jsonb-lijst, velden als de kolommen) voor wedstrijd w wegschrijven. */
create function public._statistieken_zetten(w public.wedstrijden, p_regels jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_regels) <> 'array' or jsonb_array_length(p_regels) > 12 then raise exception 'Ongeldige statistieken'; end if;
  delete from public.wedstrijd_statistieken where wedstrijd_id = w.id;
  insert into public.wedstrijd_statistieken (wedstrijd_id, toernooi_id, deelnemer, persoon_id, punten, darts,
    first9_punten, first9_darts, n180, n140, n100, hoogste_finish, checkouts, darts_op_dubbel, kortste_leg, legs_gewonnen)
  select w.id, w.toernooi_id, r.deelnemer, r.persoon, r.punten, r.darts, r.first9_punten, r.first9_darts,
         r.n180, r.n140, r.n100, r.hoogste_finish, r.checkouts, r.darts_op_dubbel, r.kortste_leg, r.legs_gewonnen
  from jsonb_to_recordset(p_regels) as r(deelnemer text, persoon uuid, punten int, darts int, first9_punten int,
    first9_darts int, n180 int, n140 int, n100 int, hoogste_finish int, checkouts int, darts_op_dubbel int,
    kortste_leg int, legs_gewonnen int)
  where r.deelnemer in (w.deelnemer_a, w.deelnemer_b);
end $$;

/* Aanvullen door de server (bijv. wedstrijden die al bevestigd waren vóór deze migratie). */
create function public.statistieken_aanvullen(p_wedstrijd uuid, p_regels jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wedstrijden;
begin
  select * into w from public.wedstrijden where id = p_wedstrijd;
  if w.id is null then raise exception 'Onbekende wedstrijd'; end if;
  perform public._statistieken_zetten(w, p_regels);
end $$;

revoke execute on function public._statistieken_zetten(public.wedstrijden, jsonb) from public, anon, authenticated;
revoke execute on function public.bord_api_statistieken(text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.statistieken_aanvullen(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.bord_api_statistieken(text, uuid, jsonb) to service_role;
grant execute on function public.statistieken_aanvullen(uuid, jsonb) to service_role;
