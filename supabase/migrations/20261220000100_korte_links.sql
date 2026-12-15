-- Korte links
--
-- Inschrijven:  <site>/<korte_naam>, bijv. /kersttoernooi-2026 (de organisator kan de naam aanpassen).
-- Scherm:       <site>/s/<schermkort>, bijv. /s/K7PX4M: 6 tekens zonder 0/O, 1/I/L, makkelijk op een tv te typen.
-- De lange links (/inschrijven/<publieke_slug> en /scherm/<schermcode>) blijven gewoon werken.

-- namen die al een pagina van de site zijn (of van Supabase via dezelfde domeinnaam)
create function public._gereserveerde_naam(n text) returns boolean
language sql immutable set search_path = '' as $$
  select n = any (array[
    'dashboard', 'historie', 'spelers', 'sponsoren', 'account', 'beheer', 'toernooien', 'inloggen', 'registreren',
    'wachtwoord-vergeten', 'wachtwoord-herstellen', 'inschrijven', 'afmelden', 'scherm', 's', 'uitnodiging', 'auth',
    'geblokkeerd', 'offline', 'api', 'rest', 'realtime', 'storage', 'graphql', 'functions', 'admin', 'beheerder',
    'studio', 'manifest', 'sw', 'favicon', 'robots', 'sitemap', 'nieuw', 'toernooi'])
$$;

create function public._naam_naar_link(t text) returns text
language sql immutable set search_path = '' as $$
  select left(trim(both '-' from regexp_replace(
    translate(lower(coalesce(t, '')), 'áàâäãåéèêëíìîïóòôöõúùûüýÿñçß''', 'aaaaaaeeeeiiiiooooouuuuyyncs'),
    '[^a-z0-9]+', '-', 'g')), 40)
$$;

alter table public.toernooien
  add column korte_naam text unique
    constraint toernooien_korte_naam_vorm check (korte_naam ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$' and not public._gereserveerde_naam(korte_naam)),
  add column schermkort text unique
    constraint toernooien_schermkort_vorm check (schermkort ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$');

/* Vrije korte naam op basis van de toernooinaam (met het jaar erbij als dat er nog niet in staat). */
create function public._vrije_korte_naam(p_naam text, p_datum date, p_id uuid) returns text
language plpgsql set search_path = '' as $$
declare basis text := public._naam_naar_link(p_naam); kandidaat text; i int := 1;
begin
  if basis !~ '(19|20)[0-9]{2}' and p_datum is not null then basis := left(basis, 35) || '-' || extract(year from p_datum)::int; end if;
  basis := trim(both '-' from basis);
  if basis = '' or public._gereserveerde_naam(basis) then basis := 'toernooi-' || coalesce(extract(year from p_datum)::int::text, 'nieuw'); end if;
  kandidaat := basis;
  while exists (select 1 from public.toernooien where korte_naam = kandidaat and id is distinct from p_id) loop
    i := i + 1;
    kandidaat := left(basis, 37) || '-' || i;
  end loop;
  return kandidaat;
end $$;

create function public._nieuwe_schermkort() returns text
language plpgsql set search_path = '' as $$
declare tekens constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; b bytea;
begin
  loop
    b := extensions.gen_random_bytes(6);
    c := '';
    for k in 0..5 loop c := c || substr(tekens, 1 + (get_byte(b, k) % length(tekens)), 1); end loop;
    exit when not exists (select 1 from public.toernooien where schermkort = c);
  end loop;
  return c;
end $$;

create function public._korte_links_invullen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.korte_naam is null or new.korte_naam = '' then new.korte_naam := public._vrije_korte_naam(new.naam, new.datum, new.id); end if;
  if new.schermkort is null then new.schermkort := public._nieuwe_schermkort(); end if;
  return new;
end $$;
create trigger korte_links_invullen before insert on public.toernooien
  for each row execute function public._korte_links_invullen();

-- bestaande toernooien (oudste eerst, die krijgen de naam zonder volgnummer)
do $$
declare r record;
begin
  for r in select id, naam, datum from public.toernooien order by aangemaakt_op, id loop
    update public.toernooien set korte_naam = public._vrije_korte_naam(r.naam, r.datum, r.id), schermkort = public._nieuwe_schermkort()
    where id = r.id;
  end loop;
end $$;
alter table public.toernooien alter column korte_naam set not null, alter column schermkort set not null;

/* Opzoeken voor de openbare korte links (ook zonder login). */
create function public.korte_link(p_naam text) returns text
language sql stable security definer set search_path = '' as $$
  select publieke_slug from public.toernooien where korte_naam = lower(p_naam)
$$;
create function public.scherm_kort(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select schermcode from public.toernooien where schermkort = upper(p_code)
$$;
grant execute on function public.korte_link(text), public.scherm_kort(text) to anon, authenticated;

/* Nieuwe schermlink: ook een nieuwe korte code (de oude werkt dan niet meer). */
create or replace function public.schermcode_vernieuwen(p_toernooi uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Alleen de organisator kan de schermlink vernieuwen'; end if;
  update public.toernooien set schermcode = c, schermkort = public._nieuwe_schermkort() where id = p_toernooi;
  return c;
end $$;

revoke execute on function public._vrije_korte_naam(text, date, uuid), public._nieuwe_schermkort(), public._korte_links_invullen() from public, anon, authenticated;
