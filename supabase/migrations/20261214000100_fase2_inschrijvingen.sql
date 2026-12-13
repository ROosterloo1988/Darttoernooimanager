-- Fase 2: voorinschrijving, statussen (aangemeld / betaald / aanwezig / afgemeld / wachtlijst), inchecken en betalingen.
-- Contactgegevens (e-mail, telefoon) staan alleen bij de inschrijving, niet bij de vaste speler (AVG).

create table public.inschrijvingen (
  id uuid primary key default gen_random_uuid(),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  persoon_id uuid not null references public.personen (id) on delete cascade,
  status text not null default 'aangemeld' check (status in ('aangemeld', 'wachtlijst', 'afgemeld')),
  wachtlijst_positie int,
  betaald_op timestamptz,
  aanwezig_op timestamptz,
  bron text not null default 'online' check (bron in ('online', 'organisator', 'ter_plekke', 'import')),
  email text,
  telefoon text,
  afmeld_token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  aangemeld_op timestamptz not null default now(),
  bijgewerkt_op timestamptz not null default now(),
  check ((status = 'wachtlijst') = (wachtlijst_positie is not null))
);
create unique index inschrijvingen_persoon_uniek on public.inschrijvingen (toernooi_id, persoon_id);
create index inschrijvingen_toernooi_idx on public.inschrijvingen (toernooi_id, status);
create index inschrijvingen_persoon_idx on public.inschrijvingen (persoon_id);
create trigger inschrijvingen_bijgewerkt before update on public.inschrijvingen
  for each row execute function public.bijgewerkt_op_zetten();

-- Betalingen: nu handmatig (contant/Tikkie); later online (bijv. Mollie: status 'open' + provider_ref, webhook zet 'betaald').
create table public.betalingen (
  id uuid primary key default gen_random_uuid(),
  inschrijving_id uuid not null references public.inschrijvingen (id) on delete cascade,
  bedrag_centen int not null default 0 check (bedrag_centen >= 0),
  methode text not null check (methode in ('contant', 'tikkie', 'pin', 'overig', 'mollie')),
  status text not null default 'betaald' check (status in ('open', 'betaald', 'mislukt', 'teruggedraaid')),
  provider_ref text,
  door uuid references public.profielen (id) on delete set null,
  aangemaakt_op timestamptz not null default now(),
  betaald_op timestamptz
);
create index betalingen_inschrijving_idx on public.betalingen (inschrijving_id);

-- ============ HULPFUNCTIES ============

-- Vaste speler opzoeken op naam (per organisator), of aanmaken
create function public._persoon_voor_naam(p_eigenaar uuid, p_naam text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_naam text := regexp_replace(trim(p_naam), '\s+', ' ', 'g');
begin
  if length(v_naam) < 1 or length(v_naam) > 80 then raise exception 'Vul een naam in (maximaal 80 tekens).'; end if;
  select id into v_id from public.personen
    where eigenaar_id = p_eigenaar and verwijderd_op is null and genormaliseerde_naam = lower(v_naam);
  if v_id is null then
    insert into public.personen (eigenaar_id, naam) values (p_eigenaar, v_naam) returning id into v_id;
  end if;
  return v_id;
end $$;

-- Aantal plekken bezet (status aangemeld)
create function public._bezet(p_toernooi uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.inschrijvingen where toernooi_id = p_toernooi and status = 'aangemeld'
$$;

-- Wachtlijst doorschuiven zolang er plek is. Geeft de doorgeschoven inschrijvingen terug (voor de mail).
create function public._wachtlijst_doorschuiven(p_toernooi uuid) returns setof uuid
language plpgsql security definer set search_path = '' as $$
declare v_max int; v_id uuid;
begin
  select max_deelnemers into v_max from public.toernooien where id = p_toernooi for update;
  loop
    exit when v_max is not null and public._bezet(p_toernooi) >= v_max;
    select id into v_id from public.inschrijvingen
      where toernooi_id = p_toernooi and status = 'wachtlijst' order by wachtlijst_positie, aangemeld_op limit 1;
    exit when v_id is null;
    update public.inschrijvingen set status = 'aangemeld', wachtlijst_positie = null where id = v_id;
    return next v_id;
  end loop;
  -- posities hernummeren (1, 2, 3 …)
  update public.inschrijvingen i set wachtlijst_positie = r.nr
    from (select id, row_number() over (order by wachtlijst_positie, aangemeld_op) as nr
          from public.inschrijvingen where toernooi_id = p_toernooi and status = 'wachtlijst') r
    where i.id = r.id and i.wachtlijst_positie is distinct from r.nr;
end $$;

create function public._volgende_positie(p_toernooi uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(wachtlijst_positie), 0) + 1 from public.inschrijvingen where toernooi_id = p_toernooi and status = 'wachtlijst'
$$;

-- Gemeenschappelijke inschrijflogica (openbaar en door organisator/medewerker)
create function public._inschrijving_maken(
  p_toernooi uuid, p_naam text, p_email text, p_telefoon text, p_bron text, p_negeer_max boolean
) returns public.inschrijvingen
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; v_persoon uuid; r public.inschrijvingen; v_status text;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel text := nullif(trim(coalesce(p_telefoon, '')), '');
begin
  select * into t from public.toernooien where id = p_toernooi for update;
  if not found then raise exception 'Toernooi niet gevonden'; end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Vul een geldig e-mailadres in.'; end if;
  if v_tel is not null and (length(v_tel) > 30 or v_tel !~ '^[0-9 +()-]+$') then raise exception 'Ongeldig telefoonnummer.'; end if;
  v_persoon := public._persoon_voor_naam(t.eigenaar_id, p_naam);
  select * into r from public.inschrijvingen where toernooi_id = p_toernooi and persoon_id = v_persoon;
  if found and r.status <> 'afgemeld' then
    raise exception 'Er staat al iemand met de naam "%" ingeschreven. Voeg bijvoorbeeld een voorletter of achternaam toe.', trim(p_naam);
  end if;
  v_status := case when p_negeer_max or t.max_deelnemers is null or public._bezet(p_toernooi) < t.max_deelnemers then 'aangemeld' else 'wachtlijst' end;
  if found then -- eerder afgemeld: opnieuw aanmelden
    update public.inschrijvingen set status = v_status,
      wachtlijst_positie = case when v_status = 'wachtlijst' then public._volgende_positie(p_toernooi) end,
      email = coalesce(v_email, email), telefoon = coalesce(v_tel, telefoon), aangemeld_op = now(), bron = p_bron
      where id = r.id returning * into r;
  else
    insert into public.inschrijvingen (toernooi_id, persoon_id, status, wachtlijst_positie, email, telefoon, bron)
      values (p_toernooi, v_persoon, v_status, case when v_status = 'wachtlijst' then public._volgende_positie(p_toernooi) end, v_email, v_tel, p_bron)
      returning * into r;
  end if;
  return r;
end $$;

-- ============ OPENBAAR (zonder login) ============

-- Gegevens voor de openbare inschrijfpagina
create function public.inschrijfpagina(p_slug text)
returns table (toernooi_id uuid, naam text, datum date, starttijd time, locatie text, inschrijfgeld_centen int,
  inschrijving_sluit_op timestamptz, status text, open boolean, max_deelnemers int, aangemeld int, vol boolean,
  organisatie text, logo_pad text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.naam, t.datum, t.starttijd, t.locatie, t.inschrijfgeld_centen, t.inschrijving_sluit_op, t.status,
    (t.status = 'inschrijving' and (t.inschrijving_sluit_op is null or t.inschrijving_sluit_op > now())
      and not exists (select 1 from public.profielen p where p.id = t.eigenaar_id and p.geblokkeerd_op is not null)),
    t.max_deelnemers, public._bezet(t.id), (t.max_deelnemers is not null and public._bezet(t.id) >= t.max_deelnemers),
    coalesce(nullif(p.organisatie_naam, ''), p.naam), p.logo_pad
  from public.toernooien t join public.profielen p on p.id = t.eigenaar_id
  where t.publieke_slug = p_slug
$$;

-- Openbaar inschrijven
create function public.inschrijven(p_slug text, p_naam text, p_email text, p_telefoon text)
returns table (inschrijving_id uuid, status text, wachtlijst_positie int, afmeld_token text)
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; r public.inschrijvingen;
begin
  select * into t from public.toernooien where publieke_slug = p_slug;
  if not found then raise exception 'Toernooi niet gevonden'; end if;
  if t.status <> 'inschrijving' or (t.inschrijving_sluit_op is not null and t.inschrijving_sluit_op <= now()) then
    raise exception 'De inschrijving voor dit toernooi is gesloten.';
  end if;
  if exists (select 1 from public.profielen where id = t.eigenaar_id and geblokkeerd_op is not null) then
    raise exception 'De inschrijving voor dit toernooi is gesloten.';
  end if;
  if coalesce(trim(p_email), '') = '' then raise exception 'Vul je e-mailadres in.'; end if;
  -- eenvoudige bescherming tegen misbruik: maximaal 10 inschrijvingen per e-mailadres per toernooi
  if (select count(*) from public.inschrijvingen where toernooi_id = t.id and email = lower(trim(p_email))) >= 10 then
    raise exception 'Met dit e-mailadres zijn al te veel inschrijvingen gedaan.';
  end if;
  r := public._inschrijving_maken(t.id, p_naam, p_email, p_telefoon, 'online', false);
  return query select r.id, r.status, r.wachtlijst_positie, r.afmeld_token;
end $$;

-- Gegevens voor de afmeldpagina (link in de bevestigingsmail)
create function public.afmeld_info(p_token text)
returns table (naam text, toernooi text, datum date, status text, mag_afmelden boolean)
language sql stable security definer set search_path = '' as $$
  select pe.naam, t.naam, t.datum, i.status, (i.status <> 'afgemeld' and t.status in ('concept', 'inschrijving'))
  from public.inschrijvingen i join public.toernooien t on t.id = i.toernooi_id join public.personen pe on pe.id = i.persoon_id
  where i.afmeld_token = p_token
$$;

-- Zelf afmelden via de link; geeft doorgeschoven inschrijvingen terug
create function public.afmelden_via_token(p_token text) returns setof uuid
language plpgsql security definer set search_path = '' as $$
declare i public.inschrijvingen; t public.toernooien;
begin
  select * into i from public.inschrijvingen where afmeld_token = p_token for update;
  if not found then raise exception 'Inschrijving niet gevonden'; end if;
  select * into t from public.toernooien where id = i.toernooi_id;
  if t.status not in ('concept', 'inschrijving') then raise exception 'Afmelden kan niet meer; neem contact op met de organisatie.'; end if;
  if i.status = 'afgemeld' then return; end if;
  update public.inschrijvingen set status = 'afgemeld', wachtlijst_positie = null where id = i.id;
  return query select * from public._wachtlijst_doorschuiven(i.toernooi_id);
end $$;

-- ============ BEDIENEN (organisator en medewerkers) ============

create function public._mag_inschrijving(p_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  select toernooi_id into v_t from public.inschrijvingen where id = p_id;
  if v_t is null or not public.mag_bedienen(v_t) then raise exception 'Geen toegang'; end if;
  return v_t;
end $$;

-- Speler toevoegen (vooraf of ter plekke). Ter plekke: direct aanwezig en eventueel betaald, ook boven het maximum.
create function public.inschrijving_toevoegen(
  p_toernooi uuid, p_naam text, p_email text, p_telefoon text, p_ter_plekke boolean, p_betaald_methode text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.inschrijvingen; v_bedrag int;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang'; end if;
  r := public._inschrijving_maken(p_toernooi, p_naam, p_email, p_telefoon, case when p_ter_plekke then 'ter_plekke' else 'organisator' end, p_ter_plekke);
  if p_ter_plekke then
    update public.inschrijvingen set aanwezig_op = now() where id = r.id;
  end if;
  if p_betaald_methode is not null and p_betaald_methode <> '' then
    perform public.betaling_registreren(r.id, p_betaald_methode);
  end if;
  return r.id;
end $$;

-- Status wijzigen; geeft doorgeschoven inschrijvingen terug
create function public.inschrijving_status(p_id uuid, p_status text) returns setof uuid
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; i public.inschrijvingen;
begin
  v_t := public._mag_inschrijving(p_id);
  if p_status not in ('aangemeld', 'wachtlijst', 'afgemeld') then raise exception 'Ongeldige status'; end if;
  perform 1 from public.toernooien where id = v_t for update;
  select * into i from public.inschrijvingen where id = p_id;
  if i.status = p_status then return; end if;
  update public.inschrijvingen set status = p_status,
    wachtlijst_positie = case when p_status = 'wachtlijst' then public._volgende_positie(v_t) end,
    aanwezig_op = case when p_status = 'aangemeld' then aanwezig_op end
    where id = p_id;
  if i.status = 'aangemeld' then
    return query select * from public._wachtlijst_doorschuiven(v_t);
  else
    perform public._wachtlijst_doorschuiven(v_t); -- alleen hernummeren
  end if;
end $$;

-- Inchecken / check-in ongedaan maken. Inchecken van iemand op de wachtlijst of afgemeld zet hem op aangemeld.
create function public.inschrijving_aanwezig(p_id uuid, p_aanwezig boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  v_t := public._mag_inschrijving(p_id);
  if p_aanwezig then
    update public.inschrijvingen set aanwezig_op = coalesce(aanwezig_op, now()), status = 'aangemeld', wachtlijst_positie = null where id = p_id;
    perform public._wachtlijst_doorschuiven(v_t);
  else
    update public.inschrijvingen set aanwezig_op = null where id = p_id;
  end if;
end $$;

create function public.betaling_registreren(p_id uuid, p_methode text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_bedrag int;
begin
  v_t := public._mag_inschrijving(p_id);
  if exists (select 1 from public.inschrijvingen where id = p_id and betaald_op is not null) then return; end if;
  select inschrijfgeld_centen into v_bedrag from public.toernooien where id = v_t;
  insert into public.betalingen (inschrijving_id, bedrag_centen, methode, status, door, betaald_op)
    values (p_id, v_bedrag, coalesce(nullif(p_methode, ''), 'contant'), 'betaald', auth.uid(), now());
  update public.inschrijvingen set betaald_op = now() where id = p_id;
end $$;

create function public.betaling_ongedaan(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._mag_inschrijving(p_id);
  update public.betalingen set status = 'teruggedraaid' where inschrijving_id = p_id and status = 'betaald';
  update public.inschrijvingen set betaald_op = null where id = p_id;
end $$;

-- Naam / contactgegevens corrigeren
create function public.inschrijving_bewerken(p_id uuid, p_naam text, p_email text, p_telefoon text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_eig uuid; v_persoon uuid;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel text := nullif(trim(coalesce(p_telefoon, '')), '');
begin
  v_t := public._mag_inschrijving(p_id);
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Vul een geldig e-mailadres in.'; end if;
  if v_tel is not null and (length(v_tel) > 30 or v_tel !~ '^[0-9 +()-]+$') then raise exception 'Ongeldig telefoonnummer.'; end if;
  select eigenaar_id into v_eig from public.toernooien where id = v_t;
  v_persoon := public._persoon_voor_naam(v_eig, p_naam);
  if exists (select 1 from public.inschrijvingen where toernooi_id = v_t and persoon_id = v_persoon and id <> p_id) then
    raise exception 'Er staat al iemand met de naam "%" in dit toernooi.', trim(p_naam);
  end if;
  update public.inschrijvingen set persoon_id = v_persoon, email = v_email, telefoon = v_tel where id = p_id;
end $$;

-- Na wijzigen van het maximum: wachtlijst doorschuiven (alleen eigenaar)
create function public.wachtlijst_bijwerken(p_toernooi uuid) returns setof uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Geen toegang'; end if;
  return query select * from public._wachtlijst_doorschuiven(p_toernooi);
end $$;

-- AVG: contactgegevens van alle inschrijvingen van een toernooi wissen (bijv. na afloop)
create function public.contactgegevens_wissen(p_toernooi uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Geen toegang'; end if;
  update public.inschrijvingen set email = null, telefoon = null where toernooi_id = p_toernooi and (email is not null or telefoon is not null);
  get diagnostics n = row_count;
  return n;
end $$;

-- Speler verwijderen wist nu ook de contactgegevens bij zijn inschrijvingen
create or replace function public.persoon_verwijderen(p_persoon uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.personen where id = p_persoon and eigenaar_id = auth.uid()) or not public.is_actief() then
    raise exception 'Geen toegang';
  end if;
  update public.personen set naam = 'Verwijderde speler ' || left(id::text, 4), verwijderd_op = now() where id = p_persoon;
  update public.inschrijvingen set email = null, telefoon = null where persoon_id = p_persoon;
end $$;

-- ============ RLS ============
alter table public.inschrijvingen enable row level security;
alter table public.betalingen enable row level security;

-- lezen: organisator en medewerkers; wijzigen gaat via de functies hierboven; verwijderen alleen door de organisator
create policy "inschrijvingen lezen" on public.inschrijvingen for select to authenticated
  using (public.mag_bedienen(toernooi_id));
create policy "inschrijvingen verwijderen" on public.inschrijvingen for delete to authenticated
  using (public.is_eigenaar(toernooi_id));

create policy "betalingen lezen" on public.betalingen for select to authenticated
  using (exists (select 1 from public.inschrijvingen i where i.id = inschrijving_id and public.mag_bedienen(i.toernooi_id)));

-- medewerkers mogen de namen zien van spelers in hun toernooi
create policy "personen medewerker inschrijving" on public.personen for select to authenticated
  using (exists (select 1 from public.inschrijvingen i where i.persoon_id = personen.id and public.is_medewerker(i.toernooi_id)));

-- interne functies niet rechtstreeks aanroepbaar
revoke execute on function public._persoon_voor_naam(uuid, text) from public, anon, authenticated;
revoke execute on function public._bezet(uuid) from public, anon, authenticated;
revoke execute on function public._wachtlijst_doorschuiven(uuid) from public, anon, authenticated;
revoke execute on function public._volgende_positie(uuid) from public, anon, authenticated;
revoke execute on function public._inschrijving_maken(uuid, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public._mag_inschrijving(uuid) from public, anon, authenticated;
revoke execute on function public.inschrijving_toevoegen(uuid, text, text, text, boolean, text) from public, anon;
revoke execute on function public.inschrijving_status(uuid, text) from public, anon;
revoke execute on function public.inschrijving_aanwezig(uuid, boolean) from public, anon;
revoke execute on function public.betaling_registreren(uuid, text) from public, anon;
revoke execute on function public.betaling_ongedaan(uuid) from public, anon;
revoke execute on function public.inschrijving_bewerken(uuid, text, text, text) from public, anon;
revoke execute on function public.wachtlijst_bijwerken(uuid) from public, anon;
revoke execute on function public.contactgegevens_wissen(uuid) from public, anon;
grant execute on function public.inschrijfpagina(text) to anon, authenticated;
grant execute on function public.inschrijven(text, text, text, text) to anon, authenticated;
grant execute on function public.afmeld_info(text) to anon, authenticated;
grant execute on function public.afmelden_via_token(text) to anon, authenticated;

-- Realtime: incheckschermen op meerdere apparaten blijven gelijk
alter publication supabase_realtime add table public.inschrijvingen;
