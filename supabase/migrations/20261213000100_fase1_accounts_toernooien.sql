-- Fase 1: accounts, rollen, toernooien, medewerkers per toernooi en de historie-structuur.
-- Rechten worden in de database afgedwongen met Row Level Security (RLS).

-- ============ PROFIELEN ============
create table public.profielen (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  naam text not null default '',
  organisatie_naam text not null default '',   -- getoond op inschrijfpagina en publieksscherm
  logo_pad text,                               -- organisatielogo (opslag volgt in fase 5)
  rol text not null default 'organisator' check (rol in ('beheerder', 'organisator')),
  geblokkeerd_op timestamptz,
  aangemaakt_op timestamptz not null default now()
);
comment on table public.profielen is 'Eén rij per account. Medewerkers zijn gewone accounts die aan een toernooi zijn gekoppeld.';

-- nieuw account → profiel aanmaken
create function public.nieuw_profiel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profielen (id, email, naam, organisatie_naam)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'naam', ''),
    coalesce(new.raw_user_meta_data ->> 'organisatie_naam', '')
  );
  return new;
end $$;
create trigger na_nieuwe_gebruiker after insert on auth.users
  for each row execute function public.nieuw_profiel();

-- e-mailwijziging in auth doorzetten naar het profiel
create function public.email_bijwerken() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    update public.profielen set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end $$;
create trigger na_email_wijziging after update of email on auth.users
  for each row execute function public.email_bijwerken();

-- ============ HULPFUNCTIES VOOR RECHTEN ============
create function public.is_actief() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen where id = auth.uid() and geblokkeerd_op is null)
$$;

create function public.is_beheerder() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profielen where id = auth.uid() and geblokkeerd_op is null and rol = 'beheerder')
$$;

-- rol/blokkade alleen door een beheerder te wijzigen; een beheerder kan zichzelf niet blokkeren
create function public.profiel_bescherming() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;            -- service-rol / migraties
  if not public.is_beheerder() then
    new.rol := old.rol;
    new.geblokkeerd_op := old.geblokkeerd_op;
  elsif new.id = auth.uid() then
    new.geblokkeerd_op := old.geblokkeerd_op;
    new.rol := old.rol;
  end if;
  new.email := old.email;                                     -- komt uit auth.users
  return new;
end $$;
create trigger profiel_bescherming before update on public.profielen
  for each row execute function public.profiel_bescherming();

-- ============ TOERNOOIEN ============
create table public.toernooien (
  id uuid primary key default gen_random_uuid(),
  eigenaar_id uuid not null references public.profielen (id) on delete cascade,
  naam text not null check (length(trim(naam)) between 1 and 120),
  datum date not null,
  starttijd time,
  locatie text not null default '',
  borden int not null default 4 check (borden between 1 and 64),
  max_deelnemers int check (max_deelnemers is null or max_deelnemers between 2 and 1024),
  inschrijfgeld_centen int not null default 0 check (inschrijfgeld_centen >= 0),
  inschrijving_sluit_op timestamptz,
  -- speelformat: startscore, best of (poule/knock-out/finale)
  speelformat jsonb not null default '{"startscore":501,"poule_best_of":3,"ko_best_of":3,"finale_best_of":5}',
  -- doorgang: winnaars = plek 1..n naar WR; verliezers = aantal plekken daarna naar VR (0 = geen VR, -1 = alle overigen)
  doorgang jsonb not null default '{"winnaars":2,"verliezers":2,"derde_plaats_wr":false,"derde_plaats_vr":false}',
  status text not null default 'concept' check (status in ('concept', 'inschrijving', 'bezig', 'afgerond')),
  publieke_slug text not null unique default replace(gen_random_uuid()::text, '-', ''),
  schermcode text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  gekopieerd_van uuid references public.toernooien (id) on delete set null,
  aangemaakt_op timestamptz not null default now(),
  bijgewerkt_op timestamptz not null default now()
);
create index toernooien_eigenaar_idx on public.toernooien (eigenaar_id, datum desc);

create function public.bijgewerkt_op_zetten() returns trigger
language plpgsql set search_path = '' as $$
begin new.bijgewerkt_op := now(); return new; end $$;
create trigger toernooien_bijgewerkt before update on public.toernooien
  for each row execute function public.bijgewerkt_op_zetten();

-- ============ MEDEWERKERS PER TOERNOOI ============
create table public.toernooi_medewerkers (
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  profiel_id uuid not null references public.profielen (id) on delete cascade,
  toegevoegd_op timestamptz not null default now(),
  primary key (toernooi_id, profiel_id)
);
create index toernooi_medewerkers_profiel_idx on public.toernooi_medewerkers (profiel_id);

create table public.uitnodigingen (
  id uuid primary key default gen_random_uuid(),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  aangemaakt_door uuid not null references public.profielen (id) on delete cascade,
  aangemaakt_op timestamptz not null default now(),
  verloopt_op timestamptz not null default now() + interval '14 days',
  geaccepteerd_op timestamptz,
  geaccepteerd_door uuid references public.profielen (id) on delete set null
);
create index uitnodigingen_toernooi_idx on public.uitnodigingen (toernooi_id);

create function public.is_eigenaar(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_actief() and exists (select 1 from public.toernooien where id = t and eigenaar_id = auth.uid())
$$;

create function public.is_medewerker(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_actief() and exists (select 1 from public.toernooi_medewerkers where toernooi_id = t and profiel_id = auth.uid())
$$;

create function public.mag_bedienen(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_eigenaar(t) or public.is_medewerker(t)
$$;

-- eigenaar mag de profielen van zijn medewerkers zien (naam/e-mail in de lijst)
create function public.is_mijn_medewerker(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_actief() and exists (
    select 1 from public.toernooi_medewerkers m join public.toernooien t on t.id = m.toernooi_id
    where m.profiel_id = p and t.eigenaar_id = auth.uid())
$$;

-- uitnodiging bekijken (zonder in te loggen hoeft de naam van het toernooi niet geheim te zijn)
create function public.uitnodiging_info(p_token text) returns table (toernooi_naam text, organisatie text, email text, geldig boolean)
language sql stable security definer set search_path = '' as $$
  select t.naam, coalesce(nullif(p.organisatie_naam, ''), p.naam), u.email,
         (u.geaccepteerd_op is null and u.verloopt_op > now())
  from public.uitnodigingen u
  join public.toernooien t on t.id = u.toernooi_id
  join public.profielen p on p.id = t.eigenaar_id
  where u.token = p_token
$$;

-- uitnodiging accepteren: ingelogd, met hetzelfde e-mailadres als de uitnodiging
create function public.accepteer_uitnodiging(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u public.uitnodigingen; mijn_email text;
begin
  if auth.uid() is null or not public.is_actief() then raise exception 'Niet ingelogd'; end if;
  select * into u from public.uitnodigingen where token = p_token for update;
  if not found then raise exception 'Uitnodiging niet gevonden'; end if;
  if u.geaccepteerd_op is not null then raise exception 'Deze uitnodiging is al gebruikt'; end if;
  if u.verloopt_op < now() then raise exception 'Deze uitnodiging is verlopen'; end if;
  select email into mijn_email from public.profielen where id = auth.uid();
  if lower(mijn_email) <> lower(u.email) then
    raise exception 'Deze uitnodiging is voor %. Log in met dat e-mailadres.', u.email;
  end if;
  insert into public.toernooi_medewerkers (toernooi_id, profiel_id) values (u.toernooi_id, auth.uid())
    on conflict do nothing;
  update public.uitnodigingen set geaccepteerd_op = now(), geaccepteerd_door = auth.uid() where id = u.id;
  return u.toernooi_id;
end $$;

-- ============ HISTORIE-STRUCTUUR ============
-- Personen: vaste spelers per organisator, alleen op naam (AVG: contactgegevens staan per inschrijving, fase 2).
create table public.personen (
  id uuid primary key default gen_random_uuid(),
  eigenaar_id uuid not null references public.profielen (id) on delete cascade,
  naam text not null check (length(trim(naam)) between 1 and 80),
  genormaliseerde_naam text generated always as (lower(regexp_replace(trim(naam), '\s+', ' ', 'g'))) stored,
  verwijderd_op timestamptz,
  aangemaakt_op timestamptz not null default now()
);
create unique index personen_naam_uniek on public.personen (eigenaar_id, genormaliseerde_naam) where verwijderd_op is null;

-- Toernooistand: hetzelfde JSON-formaat als de offline app (wordt gevuld vanaf fase 3)
create table public.toernooi_stand (
  toernooi_id uuid primary key references public.toernooien (id) on delete cascade,
  versie int not null default 0,
  stand jsonb not null default '{}',
  bijgewerkt_op timestamptz not null default now()
);

-- Eindresultaten per speler per toernooi (vastgelegd bij afronden; basis voor spelershistorie)
create table public.toernooi_resultaten (
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  persoon_id uuid not null references public.personen (id) on delete cascade,
  poule text,
  poule_bord int,
  poule_plek int check (poule_plek is null or poule_plek >= 1),
  ronde text check (ronde is null or ronde in ('WR', 'VR')),
  bereikt text,               -- bijv. 'Winnaar', 'Finale', 'Halve finale', 'Kwartfinale'
  eindplaats int,             -- 1 = winnaar van die ronde, 2 = finalist, enz. (null = uitgeschakeld in poule)
  primary key (toernooi_id, persoon_id)
);
create index toernooi_resultaten_persoon_idx on public.toernooi_resultaten (persoon_id);

-- Speler verwijderen (AVG): naam wordt geanonimiseerd, resultaten blijven kloppen
create function public.persoon_verwijderen(p_persoon uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.personen where id = p_persoon and eigenaar_id = auth.uid()) or not public.is_actief() then
    raise exception 'Geen toegang';
  end if;
  update public.personen set naam = 'Verwijderde speler ' || left(id::text, 4), verwijderd_op = now() where id = p_persoon;
end $$;

-- ============ RLS ============
alter table public.profielen enable row level security;
alter table public.toernooien enable row level security;
alter table public.toernooi_medewerkers enable row level security;
alter table public.uitnodigingen enable row level security;
alter table public.personen enable row level security;
alter table public.toernooi_stand enable row level security;
alter table public.toernooi_resultaten enable row level security;

-- profielen
create policy "eigen profiel lezen" on public.profielen for select to authenticated
  using (id = auth.uid() or public.is_beheerder() or public.is_mijn_medewerker(id));
create policy "eigen profiel wijzigen" on public.profielen for update to authenticated
  using ((id = auth.uid() and public.is_actief()) or public.is_beheerder())
  with check ((id = auth.uid() and public.is_actief()) or public.is_beheerder());

-- toernooien: eigenaar alles, medewerker alleen lezen (bedienen gaat via functies in fase 2/3)
create policy "toernooien lezen" on public.toernooien for select to authenticated
  using ((eigenaar_id = auth.uid() and public.is_actief()) or public.is_medewerker(id) or public.is_beheerder());
create policy "toernooien aanmaken" on public.toernooien for insert to authenticated
  with check (eigenaar_id = auth.uid() and public.is_actief());
create policy "toernooien wijzigen" on public.toernooien for update to authenticated
  using (eigenaar_id = auth.uid() and public.is_actief()) with check (eigenaar_id = auth.uid());
create policy "toernooien verwijderen" on public.toernooien for delete to authenticated
  using (eigenaar_id = auth.uid() and public.is_actief());

-- medewerkers
create policy "medewerkers lezen" on public.toernooi_medewerkers for select to authenticated
  using (public.is_eigenaar(toernooi_id) or (profiel_id = auth.uid() and public.is_actief()));
create policy "medewerkers verwijderen" on public.toernooi_medewerkers for delete to authenticated
  using (public.is_eigenaar(toernooi_id));

-- uitnodigingen: alleen de eigenaar (accepteren gaat via accepteer_uitnodiging)
create policy "uitnodigingen eigenaar" on public.uitnodigingen for all to authenticated
  using (public.is_eigenaar(toernooi_id))
  with check (public.is_eigenaar(toernooi_id) and aangemaakt_door = auth.uid());

-- personen: alleen de organisator zelf
create policy "personen eigenaar" on public.personen for all to authenticated
  using (eigenaar_id = auth.uid() and public.is_actief())
  with check (eigenaar_id = auth.uid() and public.is_actief());
create policy "personen medewerker lezen" on public.personen for select to authenticated
  using (exists (select 1 from public.toernooi_resultaten r where r.persoon_id = personen.id and public.is_medewerker(r.toernooi_id)));

-- stand: eigenaar en medewerkers
create policy "stand lezen" on public.toernooi_stand for select to authenticated
  using (public.mag_bedienen(toernooi_id));
create policy "stand schrijven" on public.toernooi_stand for insert to authenticated
  with check (public.mag_bedienen(toernooi_id));
create policy "stand bijwerken" on public.toernooi_stand for update to authenticated
  using (public.mag_bedienen(toernooi_id)) with check (public.mag_bedienen(toernooi_id));

-- resultaten: lezen door eigenaar/medewerker, schrijven door eigenaar
create policy "resultaten lezen" on public.toernooi_resultaten for select to authenticated
  using (public.mag_bedienen(toernooi_id));
create policy "resultaten eigenaar" on public.toernooi_resultaten for all to authenticated
  using (public.is_eigenaar(toernooi_id)) with check (public.is_eigenaar(toernooi_id));

-- functies: niet voor anonieme bezoekers, behalve de uitnodigingsinfo
revoke execute on function public.accepteer_uitnodiging(text) from public, anon;
revoke execute on function public.persoon_verwijderen(uuid) from public, anon;
grant execute on function public.uitnodiging_info(text) to anon, authenticated;
