-- Versie 2, fase 2: toernooitype (enkel/koppels), modus (handmatig/tablet per bord) en koppels.
--
-- Alles is additief: bestaande toernooien worden type 'enkel' en modus 'handmatig' en werken precies als in 0.99.
-- Een inschrijving is één deelnemer. Bij enkel is dat persoon_id (zoals altijd). Bij koppels is persoon_id de
-- eerste speler (blijft verplicht, zodat bestaande code en indexen blijven werken) en staan beide spelers in
-- inschrijving_leden. Vervangen sluit een lid af (actief_tot) en voegt een nieuw lid toe: de historie blijft.
-- In de toernooistand is de deelnemer bij koppels de inschrijving: players[] = {id: inschrijving_id, name, leden}.
-- De naam is de teamnaam of "Jan & Piet" (zelfde regel als koppelNaam in packages/dartlogica/src/deelnemers.ts).

-- ============ INSTELLINGEN ============
alter table public.toernooien
  add column type text not null default 'enkel' constraint toernooien_type_geldig check (type in ('enkel', 'koppels')),
  add column modus text not null default 'handmatig' constraint toernooien_modus_geldig check (modus in ('handmatig', 'tablet')),
  add column inschrijfgeld_per text not null default 'deelnemer'
    constraint toernooien_inschrijfgeld_per check (inschrijfgeld_per in ('deelnemer', 'persoon'));

-- Het type ligt vast zodra er inschrijvingen zijn.
create function public._type_vast() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.type <> old.type and exists (select 1 from public.inschrijvingen where toernooi_id = new.id) then
    raise exception 'Het type (enkel of koppels) kan niet meer wijzigen: er zijn al inschrijvingen.';
  end if;
  return new;
end $$;
create trigger toernooien_type_vast before update of type on public.toernooien
  for each row execute function public._type_vast();

-- ============ KOPPELS ============
alter table public.inschrijvingen
  add column team_naam text constraint inschrijvingen_team_naam_lengte check (team_naam is null or char_length(team_naam) between 1 and 60);

create table public.inschrijving_leden (
  id uuid primary key default gen_random_uuid(),
  inschrijving_id uuid not null references public.inschrijvingen (id) on delete cascade,
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  persoon_id uuid not null references public.personen (id) on delete cascade,
  positie smallint not null check (positie in (1, 2)),
  aanwezig_op timestamptz,
  actief_vanaf timestamptz not null default now(),
  actief_tot timestamptz,
  vervangen_door uuid references public.inschrijving_leden (id) on delete set null,
  check (actief_tot is null or actief_tot >= actief_vanaf)
);
create unique index inschrijving_leden_positie on public.inschrijving_leden (inschrijving_id, positie) where actief_tot is null;
create index inschrijving_leden_toernooi_idx on public.inschrijving_leden (toernooi_id, persoon_id);
create index inschrijving_leden_persoon_idx on public.inschrijving_leden (persoon_id);
alter table public.inschrijving_leden enable row level security;
create policy "leden lezen" on public.inschrijving_leden for select to authenticated using (public.mag_bedienen(toernooi_id));
-- medewerkers mogen ook de namen van de tweede speler van een koppel zien
create policy "personen medewerker lid" on public.personen for select to authenticated
  using (exists (select 1 from public.inschrijving_leden l where l.persoon_id = personen.id and public.is_medewerker(l.toernooi_id)));
alter publication supabase_realtime add table public.inschrijving_leden;

-- Historie: bij koppels krijgt elke speler een eigen rij met dezelfde plek, plus koppel en teamnaam.
alter table public.toernooi_resultaten
  add column inschrijving_id uuid references public.inschrijvingen (id) on delete cascade,
  add column team_naam text;

-- ============ HULPFUNCTIES ============

/* Naam van een koppel: teamnaam, anders "Jan & Piet" (actieve spelers op volgorde). */
create function public._koppel_naam(p_inschrijving uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select i.team_naam from public.inschrijvingen i where i.id = p_inschrijving),
    (select string_agg(pe.naam, ' & ' order by l.positie) from public.inschrijving_leden l
       join public.personen pe on pe.id = l.persoon_id
      where l.inschrijving_id = p_inschrijving and l.actief_tot is null))
$$;

/* Een speler mag in één toernooi maar in één deelnemer zitten (behalve afgemelde inschrijvingen). */
create function public._persoon_vrij(p_toernooi uuid, p_persoon uuid, p_behalve uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_naam text;
begin
  if exists (select 1 from public.inschrijvingen i where i.toernooi_id = p_toernooi and i.persoon_id = p_persoon
               and i.status <> 'afgemeld' and i.id is distinct from p_behalve)
     or exists (select 1 from public.inschrijving_leden l join public.inschrijvingen i on i.id = l.inschrijving_id
               where l.toernooi_id = p_toernooi and l.persoon_id = p_persoon and l.actief_tot is null
                 and i.status <> 'afgemeld' and i.id is distinct from p_behalve) then
    select naam into v_naam from public.personen where id = p_persoon;
    raise exception '% staat al ingeschreven in dit toernooi. Voeg bijvoorbeeld een voorletter of achternaam toe als het iemand anders is.', v_naam;
  end if;
end $$;

/* Koppel aanwezig = beide actieve spelers aanwezig. Werkt inschrijvingen.aanwezig_op bij. */
create function public._koppel_aanwezig_bijwerken(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_aanwezig timestamptz;
begin
  select case when count(*) = 2 and count(aanwezig_op) = 2 then max(aanwezig_op) end into v_aanwezig
    from public.inschrijving_leden where inschrijving_id = p_id and actief_tot is null;
  update public.inschrijvingen set aanwezig_op = v_aanwezig where id = p_id and aanwezig_op is distinct from v_aanwezig;
end $$;

/* Gemeenschappelijke logica voor een koppel inschrijven (openbaar, door de organisatie, ter plekke, import). */
create function public._koppel_maken(
  p_toernooi uuid, p_naam1 text, p_naam2 text, p_team text, p_email text, p_telefoon text, p_bron text, p_negeer_max boolean
) returns public.inschrijvingen
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; v_p1 uuid; v_p2 uuid; r public.inschrijvingen; v_status text; v_eerder boolean;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel text := nullif(trim(coalesce(p_telefoon, '')), '');
  v_team text := nullif(regexp_replace(trim(coalesce(p_team, '')), '\s+', ' ', 'g'), '');
begin
  select * into t from public.toernooien where id = p_toernooi for update;
  if not found then raise exception 'Toernooi niet gevonden'; end if;
  if t.type <> 'koppels' then raise exception 'Dit is geen koppeltoernooi.'; end if;
  if coalesce(trim(p_naam1), '') = '' or coalesce(trim(p_naam2), '') = '' then raise exception 'Vul de namen van beide spelers in.'; end if;
  if v_team is not null and length(v_team) > 60 then raise exception 'De teamnaam mag maximaal 60 tekens hebben.'; end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Vul een geldig e-mailadres in.'; end if;
  if v_tel is not null and (length(v_tel) > 30 or v_tel !~ '^[0-9 +()-]+$') then raise exception 'Ongeldig telefoonnummer.'; end if;
  v_p1 := public._persoon_voor_naam(t.eigenaar_id, p_naam1);
  v_p2 := public._persoon_voor_naam(t.eigenaar_id, p_naam2);
  if v_p1 = v_p2 then raise exception 'Vul twee verschillende spelers in.'; end if;
  select * into r from public.inschrijvingen where toernooi_id = p_toernooi and persoon_id = v_p1;
  v_eerder := found;   -- (FOUND verandert door de perform-aanroepen hieronder)
  perform public._persoon_vrij(p_toernooi, v_p1, case when v_eerder and r.status = 'afgemeld' then r.id end);
  perform public._persoon_vrij(p_toernooi, v_p2, case when v_eerder and r.status = 'afgemeld' then r.id end);
  v_status := case when p_negeer_max or t.max_deelnemers is null or public._bezet(p_toernooi) < t.max_deelnemers then 'aangemeld' else 'wachtlijst' end;
  if v_eerder then -- speler 1 was eerder afgemeld: die inschrijving opnieuw gebruiken
    update public.inschrijvingen set status = v_status, team_naam = v_team,
      wachtlijst_positie = case when v_status = 'wachtlijst' then public._volgende_positie(p_toernooi) end,
      email = coalesce(v_email, email), telefoon = coalesce(v_tel, telefoon), aangemeld_op = now(), bron = p_bron, aanwezig_op = null
      where id = r.id returning * into r;
    -- afgemeld koppel heeft nooit gespeeld: spelers opnieuw zetten (bijwerken i.p.v. verwijderen, zodat de
    -- opruimtrigger geen speler weghaalt die we meteen weer nodig hebben)
    update public.inschrijving_leden set persoon_id = case positie when 1 then v_p1 else v_p2 end, aanwezig_op = null, actief_vanaf = now()
      where inschrijving_id = r.id and actief_tot is null;
  else
    insert into public.inschrijvingen (toernooi_id, persoon_id, status, wachtlijst_positie, email, telefoon, bron, team_naam)
      values (p_toernooi, v_p1, v_status, case when v_status = 'wachtlijst' then public._volgende_positie(p_toernooi) end, v_email, v_tel, p_bron, v_team)
      returning * into r;
  end if;
  insert into public.inschrijving_leden (inschrijving_id, toernooi_id, persoon_id, positie)
    select r.id, p_toernooi, x.p, x.pos from (values (v_p1, 1::smallint), (v_p2, 2::smallint)) x(p, pos)
    where not exists (select 1 from public.inschrijving_leden l where l.inschrijving_id = r.id and l.positie = x.pos and l.actief_tot is null);
  return r;
end $$;

/* Bij enkel: een speler mag ook niet al als lid van een koppel staan (alleen relevant bij gemengd gebruik). */
create or replace function public._inschrijving_maken(
  p_toernooi uuid, p_naam text, p_email text, p_telefoon text, p_bron text, p_negeer_max boolean
) returns public.inschrijvingen
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; v_persoon uuid; r public.inschrijvingen; v_status text;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel text := nullif(trim(coalesce(p_telefoon, '')), '');
begin
  select * into t from public.toernooien where id = p_toernooi for update;
  if not found then raise exception 'Toernooi niet gevonden'; end if;
  if t.type = 'koppels' then raise exception 'Dit is een koppeltoernooi: schrijf twee spelers in.'; end if;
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

-- ============ OPENBAAR ============

-- inschrijfpagina krijgt type en inschrijfgeld_per erbij (andere uitvoer: opnieuw aanmaken)
drop function public.inschrijfpagina(text);
create function public.inschrijfpagina(p_slug text)
returns table (toernooi_id uuid, naam text, datum date, starttijd time, locatie text, inschrijfgeld_centen int,
  inschrijving_sluit_op timestamptz, status text, open boolean, max_deelnemers int, aangemeld int, vol boolean,
  organisatie text, logo_pad text, type text, inschrijfgeld_per text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.naam, t.datum, t.starttijd, t.locatie, t.inschrijfgeld_centen, t.inschrijving_sluit_op, t.status,
    (t.status = 'inschrijving' and (t.inschrijving_sluit_op is null or t.inschrijving_sluit_op > now())
      and not exists (select 1 from public.profielen p where p.id = t.eigenaar_id and p.geblokkeerd_op is not null)),
    t.max_deelnemers, public._bezet(t.id), (t.max_deelnemers is not null and public._bezet(t.id) >= t.max_deelnemers),
    coalesce(nullif(p.organisatie_naam, ''), p.naam), p.logo_pad, t.type, t.inschrijfgeld_per
  from public.toernooien t join public.profielen p on p.id = t.eigenaar_id
  where t.publieke_slug = p_slug
$$;
grant execute on function public.inschrijfpagina(text) to anon, authenticated;

/* Openbaar inschrijven als koppel (zelfde controles als inschrijven). */
create function public.inschrijven_koppel(p_slug text, p_naam1 text, p_naam2 text, p_team text, p_email text, p_telefoon text)
returns table (inschrijving_id uuid, status text, wachtlijst_positie int, afmeld_token text)
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; r public.inschrijvingen;
begin
  select * into t from public.toernooien where publieke_slug = p_slug;
  if not found then raise exception 'Toernooi niet gevonden'; end if;
  if t.status <> 'inschrijving' or (t.inschrijving_sluit_op is not null and t.inschrijving_sluit_op <= now())
     or exists (select 1 from public.profielen where id = t.eigenaar_id and geblokkeerd_op is not null) then
    raise exception 'De inschrijving voor dit toernooi is gesloten.';
  end if;
  if coalesce(trim(p_email), '') = '' then raise exception 'Vul je e-mailadres in.'; end if;
  if (select count(*) from public.inschrijvingen where toernooi_id = t.id and email = lower(trim(p_email))) >= 10 then
    raise exception 'Met dit e-mailadres zijn al te veel inschrijvingen gedaan.';
  end if;
  r := public._koppel_maken(t.id, p_naam1, p_naam2, p_team, p_email, p_telefoon, 'online', false);
  return query select r.id, r.status, r.wachtlijst_positie, r.afmeld_token;
end $$;
grant execute on function public.inschrijven_koppel(text, text, text, text, text, text) to anon, authenticated;

-- afmeldpagina: bij een koppel de koppelnaam
create or replace function public.afmeld_info(p_token text)
returns table (naam text, toernooi text, datum date, status text, mag_afmelden boolean)
language sql stable security definer set search_path = '' as $$
  select case when t.type = 'koppels' then public._koppel_naam(i.id) else pe.naam end,
    t.naam, t.datum, i.status, (i.status <> 'afgemeld' and t.status in ('concept', 'inschrijving'))
  from public.inschrijvingen i join public.toernooien t on t.id = i.toernooi_id join public.personen pe on pe.id = i.persoon_id
  where i.afmeld_token = p_token
$$;

-- ============ BEDIENEN ============

/* Koppel toevoegen (vooraf of ter plekke). Ter plekke: beide spelers direct aanwezig, ook boven het maximum. */
create function public.koppel_toevoegen(
  p_toernooi uuid, p_naam1 text, p_naam2 text, p_team text, p_email text, p_telefoon text, p_ter_plekke boolean, p_betaald_methode text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.inschrijvingen;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang'; end if;
  r := public._koppel_maken(p_toernooi, p_naam1, p_naam2, p_team, p_email, p_telefoon,
         case when p_ter_plekke then 'ter_plekke' else 'organisator' end, p_ter_plekke);
  if p_ter_plekke then
    update public.inschrijving_leden set aanwezig_op = now() where inschrijving_id = r.id and actief_tot is null;
    perform public._koppel_aanwezig_bijwerken(r.id);
  end if;
  if p_betaald_methode is not null and p_betaald_methode <> '' then
    perform public.betaling_registreren(r.id, p_betaald_methode);
  end if;
  return r.id;
end $$;

/* Eén speler van een koppel in- of uitchecken. Inchecken zet het koppel op aangemeld (zoals bij enkel). */
create function public.lid_aanwezig(p_lid uuid, p_aanwezig boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.inschrijving_leden; v_t uuid;
begin
  select * into l from public.inschrijving_leden where id = p_lid and actief_tot is null;
  if not found then raise exception 'Speler niet gevonden'; end if;
  v_t := public._mag_inschrijving(l.inschrijving_id);
  update public.inschrijving_leden set aanwezig_op = case when p_aanwezig then coalesce(aanwezig_op, now()) end where id = p_lid;
  if p_aanwezig then
    update public.inschrijvingen set status = 'aangemeld', wachtlijst_positie = null where id = l.inschrijving_id and status <> 'aangemeld';
    perform public._wachtlijst_doorschuiven(v_t);
  end if;
  perform public._koppel_aanwezig_bijwerken(l.inschrijving_id);
end $$;

/* Inchecken van een hele inschrijving: bij een koppel beide spelers tegelijk. */
create or replace function public.inschrijving_aanwezig(p_id uuid, p_aanwezig boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  v_t := public._mag_inschrijving(p_id);
  if exists (select 1 from public.inschrijving_leden where inschrijving_id = p_id and actief_tot is null) then
    update public.inschrijving_leden set aanwezig_op = case when p_aanwezig then coalesce(aanwezig_op, now()) end
      where inschrijving_id = p_id and actief_tot is null;
    if p_aanwezig then
      update public.inschrijvingen set status = 'aangemeld', wachtlijst_positie = null where id = p_id;
      perform public._wachtlijst_doorschuiven(v_t);
    end if;
    perform public._koppel_aanwezig_bijwerken(p_id);
    return;
  end if;
  if p_aanwezig then
    update public.inschrijvingen set aanwezig_op = coalesce(aanwezig_op, now()), status = 'aangemeld', wachtlijst_positie = null where id = p_id;
    perform public._wachtlijst_doorschuiven(v_t);
  else
    update public.inschrijvingen set aanwezig_op = null where id = p_id;
  end if;
end $$;

/* Betaling: bij koppels met inschrijfgeld per persoon is het bedrag twee keer het inschrijfgeld. */
create or replace function public.betaling_registreren(p_id uuid, p_methode text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_bedrag int;
begin
  v_t := public._mag_inschrijving(p_id);
  if exists (select 1 from public.inschrijvingen where id = p_id and betaald_op is not null) then return; end if;
  select inschrijfgeld_centen * case when type = 'koppels' and inschrijfgeld_per = 'persoon' then 2 else 1 end
    into v_bedrag from public.toernooien where id = v_t;
  insert into public.betalingen (inschrijving_id, bedrag_centen, methode, status, door, betaald_op)
    values (p_id, v_bedrag, coalesce(nullif(p_methode, ''), 'contant'), 'betaald', auth.uid(), now());
  update public.inschrijvingen set betaald_op = now() where id = p_id;
end $$;

/* Naam van een deelnemer in de toernooistand bijwerken (na vervangen of bewerken), als die er al in staat. */
create function public._stand_deelnemer_bijwerken(p_toernooi uuid, p_inschrijving uuid, p_label text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.toernooi_stand; v_leden jsonb; v_nieuw jsonb;
begin
  select * into s from public.toernooi_stand where toernooi_id = p_toernooi for update;
  if not found or not (s.stand -> 'players' @> jsonb_build_array(jsonb_build_object('id', p_inschrijving::text))) then return; end if;
  select coalesce(jsonb_agg(persoon_id::text order by positie), '[]'::jsonb) into v_leden
    from public.inschrijving_leden where inschrijving_id = p_inschrijving and actief_tot is null;
  select jsonb_agg(case when e ->> 'id' = p_inschrijving::text
                        then e || jsonb_build_object('name', public._koppel_naam(p_inschrijving), 'leden', v_leden) else e end order by n)
    into v_nieuw from jsonb_array_elements(s.stand -> 'players') with ordinality x(e, n);
  if v_nieuw = s.stand -> 'players' then return; end if;
  perform public._stap_vastleggen(p_toernooi, p_label, s.stand);
  update public.toernooi_stand set stand = jsonb_set(s.stand, '{players}', v_nieuw), versie = s.versie + 1, bijgewerkt_op = now()
    where toernooi_id = p_toernooi;
end $$;

/* Koppel bewerken: teamnaam en contactgegevens altijd; namen corrigeren alleen vóór de start
   (daarna: speler vervangen, zodat vastligt wie welke wedstrijden speelde). */
create function public.koppel_bewerken(p_id uuid, p_naam1 text, p_naam2 text, p_team text, p_email text, p_telefoon text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; t public.toernooien; v_p uuid; k int; v_naam text;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_tel text := nullif(trim(coalesce(p_telefoon, '')), '');
  v_team text := nullif(regexp_replace(trim(coalesce(p_team, '')), '\s+', ' ', 'g'), '');
begin
  v_t := public._mag_inschrijving(p_id);
  select * into t from public.toernooien where id = v_t for update;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Vul een geldig e-mailadres in.'; end if;
  if v_tel is not null and (length(v_tel) > 30 or v_tel !~ '^[0-9 +()-]+$') then raise exception 'Ongeldig telefoonnummer.'; end if;
  if v_team is not null and length(v_team) > 60 then raise exception 'De teamnaam mag maximaal 60 tekens hebben.'; end if;
  for k in 1..2 loop
    v_naam := case k when 1 then p_naam1 else p_naam2 end;
    if coalesce(trim(v_naam), '') = '' then raise exception 'Vul de namen van beide spelers in.'; end if;
    v_p := public._persoon_voor_naam(t.eigenaar_id, v_naam);
    if not exists (select 1 from public.inschrijving_leden where inschrijving_id = p_id and positie = k and actief_tot is null and persoon_id = v_p) then
      if t.status in ('bezig', 'afgerond') then
        raise exception 'Het toernooi is begonnen: gebruik "Speler vervangen", dan blijft vastliggen wie welke wedstrijden speelde.';
      end if;
      perform public._persoon_vrij(v_t, v_p, p_id);
      update public.inschrijving_leden set persoon_id = v_p where inschrijving_id = p_id and positie = k and actief_tot is null;
      if k = 1 then update public.inschrijvingen set persoon_id = v_p where id = p_id; end if;
    end if;
  end loop;
  if (select count(distinct persoon_id) from public.inschrijving_leden where inschrijving_id = p_id and actief_tot is null) < 2 then
    raise exception 'Vul twee verschillende spelers in.';
  end if;
  update public.inschrijvingen set team_naam = v_team, email = v_email, telefoon = v_tel where id = p_id;
  perform public._stand_deelnemer_bijwerken(v_t, p_id, 'Koppel bijgewerkt: ' || public._koppel_naam(p_id));
end $$;

/* Speler vervangen binnen een koppel (vóór of tijdens het toernooi). Het oude lid blijft bewaard met
   actief_tot, zodat vastligt wie tot wanneer meespeelde. Tijdens het toernooi is de invaller direct aanwezig. */
create function public.koppel_speler_vervangen(p_id uuid, p_positie int, p_naam text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; t public.toernooien; oud public.inschrijving_leden; v_p uuid; v_nieuw uuid; v_oudnaam text;
begin
  v_t := public._mag_inschrijving(p_id);
  select * into t from public.toernooien where id = v_t for update;
  if t.status = 'afgerond' then raise exception 'Dit toernooi is afgerond.'; end if;
  select * into oud from public.inschrijving_leden where inschrijving_id = p_id and positie = p_positie and actief_tot is null;
  if not found then raise exception 'Speler niet gevonden'; end if;
  v_p := public._persoon_voor_naam(t.eigenaar_id, p_naam);
  if v_p = oud.persoon_id then return; end if;
  perform public._persoon_vrij(v_t, v_p, null);
  if exists (select 1 from public.inschrijving_leden where inschrijving_id = p_id and actief_tot is null and persoon_id = v_p) then
    raise exception 'Die speler zit al in dit koppel.';
  end if;
  update public.inschrijving_leden set actief_tot = now() where id = oud.id;
  insert into public.inschrijving_leden (inschrijving_id, toernooi_id, persoon_id, positie, aanwezig_op)
    values (p_id, v_t, v_p, p_positie, case when t.status = 'bezig' then now() end) returning id into v_nieuw;
  update public.inschrijving_leden set vervangen_door = v_nieuw where id = oud.id;
  if p_positie = 1 then update public.inschrijvingen set persoon_id = v_p where id = p_id; end if;
  perform public._koppel_aanwezig_bijwerken(p_id);
  select naam into v_oudnaam from public.personen where id = oud.persoon_id;
  perform public._stand_deelnemer_bijwerken(v_t, p_id, 'Speler vervangen: ' || v_oudnaam || ' → ' || trim(p_naam));
end $$;

/* Back-up van de offline app importeren in een koppeltoernooi: per deelnemer twee namen (en eventueel een teamnaam).
   Geeft per koppel {id, name, leden} terug, in dezelfde volgorde (dat worden de deelnemers in de stand). */
create function public.koppels_koppelen(p_toernooi uuid, p_koppels jsonb, p_bezig boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; k jsonb; r public.inschrijvingen; v_p1 uuid; v_p2 uuid; uit uuid[] := '{}'; v_bestaand uuid;
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Alleen de organisator kan een back-up importeren'; end if;
  if jsonb_typeof(p_koppels) <> 'array' or jsonb_array_length(p_koppels) = 0 then raise exception 'De back-up bevat geen koppels'; end if;
  if jsonb_array_length(p_koppels) > 500 then raise exception 'Te veel koppels in de back-up'; end if;
  select * into t from public.toernooien where id = p_toernooi for update;
  if t.status = 'afgerond' then raise exception 'Dit toernooi is al afgerond'; end if;
  for k in select * from jsonb_array_elements(p_koppels) loop
    v_p1 := public._persoon_voor_naam(t.eigenaar_id, k ->> 'naam1');
    v_p2 := public._persoon_voor_naam(t.eigenaar_id, k ->> 'naam2');
    -- bestaand koppel met precies deze twee spelers hergebruiken
    select l1.inschrijving_id into v_bestaand from public.inschrijving_leden l1
      join public.inschrijving_leden l2 on l2.inschrijving_id = l1.inschrijving_id and l2.actief_tot is null and l2.persoon_id = v_p2
      where l1.toernooi_id = p_toernooi and l1.actief_tot is null and l1.persoon_id = v_p1 limit 1;
    if v_bestaand is not null then
      update public.inschrijvingen set status = 'aangemeld', wachtlijst_positie = null where id = v_bestaand;
      update public.inschrijving_leden set aanwezig_op = coalesce(aanwezig_op, now()) where inschrijving_id = v_bestaand and actief_tot is null;
      perform public._koppel_aanwezig_bijwerken(v_bestaand);
      uit := uit || v_bestaand;
      continue;
    end if;
    r := public._koppel_maken(p_toernooi, k ->> 'naam1', k ->> 'naam2', k ->> 'team', null, null, 'import', true);
    update public.inschrijving_leden set aanwezig_op = now() where inschrijving_id = r.id;
    perform public._koppel_aanwezig_bijwerken(r.id);
    uit := uit || r.id;
  end loop;
  perform public._wachtlijst_doorschuiven(p_toernooi);
  if p_bezig then
    update public.toernooien set status = 'bezig' where id = p_toernooi and status in ('concept', 'inschrijving');
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id::text, 'name', public._koppel_naam(x.id),
            'leden', (select jsonb_agg(l.persoon_id::text order by l.positie) from public.inschrijving_leden l
                       where l.inschrijving_id = x.id and l.actief_tot is null)) order by x.n), '[]'::jsonb)
          from unnest(uit) with ordinality x(id, n));
end $$;

-- ============ TOERNOOIVERLOOP ============

/* Inschrijving sluiten. Enkel: precies als 0.99. Koppels: de deelnemers zijn de aanwezige koppels. */
create or replace function public.toernooi_starten(p_toernooi uuid, p_versie int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.toernooi_stand; t public.toernooien; spelers jsonb; n int; nieuw jsonb; minuten int; v_wie text;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  s := public._stand_vergrendelen(p_toernooi);
  if s.versie <> p_versie then
    return jsonb_build_object('ok', false, 'versie', s.versie, 'stand', s.stand);
  end if;
  if s.stand <> '{}'::jsonb and s.stand ->> 'phase' <> 'register' then
    raise exception 'De inschrijving is al gesloten';
  end if;
  select * into t from public.toernooien where id = p_toernooi;
  if t.type = 'koppels' then
    v_wie := 'koppels';
    select coalesce(jsonb_agg(jsonb_build_object('id', i.id::text, 'name', public._koppel_naam(i.id),
             'leden', (select jsonb_agg(l.persoon_id::text order by l.positie) from public.inschrijving_leden l
                        where l.inschrijving_id = i.id and l.actief_tot is null))
             order by i.aanwezig_op, public._koppel_naam(i.id)), '[]'::jsonb), count(*)
      into spelers, n
      from public.inschrijvingen i
      where i.toernooi_id = p_toernooi and i.status = 'aangemeld' and i.aanwezig_op is not null;
  else
    v_wie := 'spelers';
    select coalesce(jsonb_agg(jsonb_build_object('id', i.persoon_id::text, 'name', p.naam) order by i.aanwezig_op, p.naam), '[]'::jsonb), count(*)
      into spelers, n
      from public.inschrijvingen i join public.personen p on p.id = i.persoon_id
      where i.toernooi_id = p_toernooi and i.status = 'aangemeld' and i.aanwezig_op is not null;
  end if;
  if n < 4 then raise exception 'Minimaal 4 aanwezige % nodig (nu %). Check eerst % in.', v_wie, n, v_wie; end if;
  minuten := coalesce((s.stand #>> '{settings,minutes}')::int, 10);
  nieuw := jsonb_build_object(
    'v', 1, 'name', t.naam, 'phase', 'pools',
    'created', (extract(epoch from now()) * 1000)::bigint, 'seq', n + 1,
    'players', spelers,
    'settings', jsonb_build_object(
      'boards', t.borden, 'minutes', minuten,
      'wCount', coalesce((t.doorgang ->> 'winnaars')::int, 2),
      'lCount', coalesce((t.doorgang ->> 'verliezers')::int, 2),
      'thirdW', coalesce((t.doorgang ->> 'derde_plaats_wr')::boolean, false),
      'thirdL', coalesce((t.doorgang ->> 'derde_plaats_vr')::boolean, false),
      'bestOfPool', coalesce((t.speelformat ->> 'poule_best_of')::int, 3),
      'bestOfKO', coalesce((t.speelformat ->> 'ko_best_of')::int, 3),
      'bestOfFinal', coalesce((t.speelformat ->> 'finale_best_of')::int, 5),
      'slipStats', true),
    'plan', null, 'pools', '[]'::jsonb, 'ko', null);
  perform public._stap_vastleggen(p_toernooi, 'Inschrijving gesloten (' || n || ' aanwezig)', s.stand);
  update public.toernooi_stand set stand = nieuw, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = p_toernooi;
  update public.toernooien set status = 'bezig' where id = p_toernooi and status in ('concept', 'inschrijving');
  return jsonb_build_object('ok', true, 'versie', s.versie + 1, 'stand', nieuw);
end $$;

/* Afronden. Enkel: precies als 0.99. Koppels: pid is de inschrijving; elke speler die in het koppel
   gespeeld heeft (ook een vervangen speler) krijgt een rij met dezelfde plek, het koppel en de teamnaam. */
create or replace function public.toernooi_afronden(p_toernooi uuid, p_resultaten jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int; v_type text;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  if jsonb_typeof(p_resultaten) <> 'array' then raise exception 'Ongeldige resultaten'; end if;
  select type into v_type from public.toernooien where id = p_toernooi;
  delete from public.toernooi_resultaten where toernooi_id = p_toernooi;
  if v_type = 'koppels' then
    insert into public.toernooi_resultaten (toernooi_id, persoon_id, poule, poule_bord, poule_plek, ronde, bereikt, eindplaats, inschrijving_id, team_naam)
    select distinct on (l.persoon_id) p_toernooi, l.persoon_id,
           left(r ->> 'poule', 10), (r ->> 'poule_bord')::int, (r ->> 'poule_plek')::int,
           case when r ->> 'ronde' in ('WR', 'VR') then r ->> 'ronde' end,
           left(r ->> 'bereikt', 40), (r ->> 'eindplaats')::int, i.id, public._koppel_naam(i.id)
    from jsonb_array_elements(p_resultaten) r
    join public.inschrijvingen i on i.toernooi_id = p_toernooi and i.id::text = r ->> 'pid'
    join public.inschrijving_leden l on l.inschrijving_id = i.id
    order by l.persoon_id, l.actief_tot nulls first;
  else
    insert into public.toernooi_resultaten (toernooi_id, persoon_id, poule, poule_bord, poule_plek, ronde, bereikt, eindplaats)
    select p_toernooi, i.persoon_id,
           left(r ->> 'poule', 10), (r ->> 'poule_bord')::int, (r ->> 'poule_plek')::int,
           case when r ->> 'ronde' in ('WR', 'VR') then r ->> 'ronde' end,
           left(r ->> 'bereikt', 40), (r ->> 'eindplaats')::int
    from jsonb_array_elements(p_resultaten) r
    join public.inschrijvingen i on i.toernooi_id = p_toernooi and i.persoon_id::text = r ->> 'pid';
  end if;
  get diagnostics n = row_count;
  update public.toernooien set status = 'afgerond' where id = p_toernooi;
  return n;
end $$;

-- Losse spelers opruimen: ook spelers die alleen als (tweede) lid van een koppel bestonden.
create or replace function public._losse_speler_opruimen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'inschrijvingen' then
    delete from public.toernooi_resultaten where toernooi_id = old.toernooi_id and persoon_id = old.persoon_id;
  end if;
  delete from public.personen p
  where p.id = old.persoon_id
    and not exists (select 1 from public.inschrijvingen i where i.persoon_id = p.id)
    and not exists (select 1 from public.inschrijving_leden l where l.persoon_id = p.id)
    and not exists (select 1 from public.toernooi_resultaten r where r.persoon_id = p.id);
  return null;
end $$;
create trigger losse_speler_na_lid after delete on public.inschrijving_leden
  for each row execute function public._losse_speler_opruimen();

-- Publieksscherm: het type erbij (bijv. "12 koppels aanwezig").
create or replace function public.scherm_ophalen(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'naam', t.naam,
    'datum', t.datum,
    'locatie', t.locatie,
    'status', t.status,
    'type', t.type,
    'organisatie', coalesce(nullif(p.organisatie_naam, ''), p.naam),
    'logo', p.logo_pad,
    'scherm', t.scherm,
    'sponsoren', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'naam', s.naam, 'logo', s.logo_pad, 'hoofdsponsor', ts.hoofdsponsor)
                       order by ts.hoofdsponsor desc, ts.volgorde, s.naam)
      from public.toernooi_sponsoren ts join public.sponsoren s on s.id = ts.sponsor_id
      where ts.toernooi_id = t.id), '[]'::jsonb),
    'aanwezig', (select count(*) from public.inschrijvingen i
                  where i.toernooi_id = t.id and i.status = 'aangemeld' and i.aanwezig_op is not null),
    'versie', coalesce(s.versie, 0),
    'stand', coalesce(s.stand, '{}'::jsonb)
  )
  from public.toernooien t
  join public.profielen p on p.id = t.eigenaar_id and p.geblokkeerd_op is null
  left join public.toernooi_stand s on s.toernooi_id = t.id
  where length(p_code) = 64 and t.schermcode = p_code
$$;

-- Realtime-seintje naar het publieksscherm als een speler van een koppel incheckt staat al goed:
-- dat wijzigt inschrijvingen.aanwezig_op (trigger scherm_inschrijving).

-- ============ RECHTEN ============
revoke execute on function public._type_vast(), public._koppel_naam(uuid), public._persoon_vrij(uuid, uuid, uuid),
  public._koppel_aanwezig_bijwerken(uuid), public._koppel_maken(uuid, text, text, text, text, text, text, boolean),
  public._stand_deelnemer_bijwerken(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.koppel_toevoegen(uuid, text, text, text, text, text, boolean, text), public.lid_aanwezig(uuid, boolean),
  public.koppel_bewerken(uuid, text, text, text, text, text), public.koppel_speler_vervangen(uuid, int, text),
  public.koppels_koppelen(uuid, jsonb, boolean) from public, anon;
grant execute on function public.koppel_toevoegen(uuid, text, text, text, text, text, boolean, text), public.lid_aanwezig(uuid, boolean),
  public.koppel_bewerken(uuid, text, text, text, text, text), public.koppel_speler_vervangen(uuid, int, text),
  public.koppels_koppelen(uuid, jsonb, boolean) to authenticated;
