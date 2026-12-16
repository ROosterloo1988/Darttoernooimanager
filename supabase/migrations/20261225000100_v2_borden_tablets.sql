-- Versie 2, fase 3: borden met een tablet.
-- - toernooi_borden: modus per bord (een bord kan terug naar handmatig, bijv. als de tablet uitvalt).
-- - bord_apparaten: gekoppelde tablets. Een tablet heeft geen Supabase-account maar een apparaattoken;
--   alleen de sha256 daarvan staat hier. Hij praat met de route handlers /api/bord/* (service-rol).
-- - bord_koppelcodes: 6 cijfers (ook in de QR-code), 10 minuten geldig, één keer te gebruiken.
-- - wedstrijden + wedstrijd_spelers: een wedstrijd die op een tabletbord klaarstaat. Handmatige wedstrijden
--   krijgen geen rij. Beurten en legs volgen in fase 4.
-- Alles is nieuw; bestaande toernooien (modus 'handmatig') merken er niets van.

-- ============ /bord is een pagina (de tablet): geen korte inschrijflink ============
update public.toernooien set korte_naam = 'bord-' || left(id::text, 4) where korte_naam = 'bord';
create or replace function public._gereserveerde_naam(n text) returns boolean
language sql immutable set search_path = '' as $$
  select n = any (array[
    'dashboard', 'historie', 'spelers', 'sponsoren', 'account', 'beheer', 'toernooien', 'inloggen', 'registreren',
    'wachtwoord-vergeten', 'wachtwoord-herstellen', 'inschrijven', 'afmelden', 'scherm', 's', 'uitnodiging', 'auth',
    'geblokkeerd', 'offline', 'api', 'rest', 'realtime', 'storage', 'graphql', 'functions', 'admin', 'beheerder',
    'studio', 'manifest', 'sw', 'favicon', 'robots', 'sitemap', 'nieuw', 'toernooi', 'bord', 'live'])
$$;

-- ============ TABELLEN ============
create table public.toernooi_borden (
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  nummer int not null check (nummer between 1 and 64),
  modus text not null check (modus in ('tablet', 'handmatig')),
  primary key (toernooi_id, nummer)
);

create table public.bord_apparaten (
  id uuid primary key default gen_random_uuid(),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  bord int check (bord between 1 and 64),
  naam text not null default 'Tablet' check (char_length(naam) between 1 and 40),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  kanaal text not null unique default replace(gen_random_uuid()::text, '-', ''),
  gekoppeld_op timestamptz not null default now(),
  ontkoppeld_op timestamptz,
  laatst_gezien timestamptz,
  status jsonb not null default '{}'
);
create unique index bord_apparaten_bord on public.bord_apparaten (toernooi_id, bord)
  where ontkoppeld_op is null and bord is not null;
create index bord_apparaten_toernooi_idx on public.bord_apparaten (toernooi_id) where ontkoppeld_op is null;

create table public.bord_koppelcodes (
  code text primary key check (code ~ '^[0-9]{6}$'),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  bord int not null check (bord between 1 and 64),
  aangemaakt_door uuid references public.profielen (id) on delete set null,
  verloopt_op timestamptz not null default now() + interval '10 minutes',
  gebruikt_op timestamptz
);

-- sleutel = wedstrijd in de stand: 'W:1:0', 'L:0:3', 'W:T' (knock-out), later ook 'P:<poule>:<nr>' (poule)
create table public.wedstrijden (
  id uuid primary key default gen_random_uuid(),
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  sleutel text not null check (char_length(sleutel) between 1 and 20),
  bord int,
  deelnemer_a text not null,
  deelnemer_b text not null,
  format jsonb not null,                      -- {start, in, uit, legs, sets} vastgelegd bij klaarzetten
  teller_deelnemer text,
  teller_persoon uuid references public.personen (id) on delete set null,
  status text not null default 'klaar' check (status in ('klaar', 'bezig', 'uitgespeeld', 'bevestigd', 'geannuleerd')),
  winnaar text,
  legs_a smallint not null default 0, legs_b smallint not null default 0,
  sets_a smallint not null default 0, sets_b smallint not null default 0,
  apparaat_id uuid references public.bord_apparaten (id) on delete set null,
  versie int not null default 1,
  aangemaakt_op timestamptz not null default now(),
  gestart_op timestamptz, uitgespeeld_op timestamptz, bevestigd_op timestamptz,
  gecorrigeerd_door uuid references public.profielen (id) on delete set null,
  check (winnaar is null or winnaar in (deelnemer_a, deelnemer_b))
);
create unique index wedstrijden_sleutel on public.wedstrijden (toernooi_id, sleutel) where status <> 'geannuleerd';
create index wedstrijden_bord_idx on public.wedstrijden (toernooi_id, bord, status);

create table public.wedstrijd_spelers (
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  deelnemer text not null,
  persoon_id uuid not null references public.personen (id) on delete cascade,
  primary key (wedstrijd_id, persoon_id)
);

-- ============ RLS: lezen voor wie het toernooi bedient, schrijven alleen via functies ============
alter table public.toernooi_borden enable row level security;
alter table public.bord_apparaten enable row level security;
alter table public.bord_koppelcodes enable row level security;
alter table public.wedstrijden enable row level security;
alter table public.wedstrijd_spelers enable row level security;
create policy "borden lezen" on public.toernooi_borden for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "apparaten lezen" on public.bord_apparaten for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "wedstrijden lezen" on public.wedstrijden for select to authenticated using (public.mag_bedienen(toernooi_id));
create policy "wedstrijdspelers lezen" on public.wedstrijd_spelers for select to authenticated
  using (exists (select 1 from public.wedstrijden w where w.id = wedstrijd_id and public.mag_bedienen(w.toernooi_id)));
-- bord_koppelcodes: geen policies (alleen via functies)

-- (token_hash is een sha256 van 32 willekeurige bytes: wie de hash ziet, kan er niets mee.)

alter publication supabase_realtime add table public.bord_apparaten;
alter publication supabase_realtime add table public.toernooi_borden;
alter publication supabase_realtime add table public.wedstrijden;

-- ============ HULPFUNCTIES ============
/* Modus van een bord: de uitzondering per bord, anders de modus van het toernooi. */
create function public._bord_modus(p_toernooi uuid, p_bord int) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select b.modus from public.toernooi_borden b where b.toernooi_id = p_toernooi and b.nummer = p_bord),
    (select t.modus from public.toernooien t where t.id = p_toernooi));
$$;
revoke execute on function public._bord_modus(uuid, int) from public, anon, authenticated;

/* Aantal borden: uit de stand (de wedstrijdtafel kan het wijzigen), anders uit het toernooi. */
create function public._aantal_borden(p_toernooi uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (s.stand -> 'settings' ->> 'boards')::int from public.toernooi_stand s where s.toernooi_id = p_toernooi),
    (select t.borden from public.toernooien t where t.id = p_toernooi), 1);
$$;
revoke execute on function public._aantal_borden(uuid) from public, anon, authenticated;

/* Seintje (zonder inhoud) naar de tablets: die halen daarna zelf hun bord op met hun token.
   Het kanaal is geheim (32 tekens) en staat alleen op de tablet. */
create function public._bord_seintje(p_toernooi uuid, p_soort text, p_bord int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  for k in select a.kanaal from public.bord_apparaten a
           where a.toernooi_id = p_toernooi and a.ontkoppeld_op is null and (p_bord is null or a.bord = p_bord)
  loop
    begin
      perform realtime.send(jsonb_build_object('soort', p_soort), 'wijziging', 'bord:' || k, false);
    exception when others then null;
    end;
  end loop;
end $$;
revoke execute on function public._bord_seintje(uuid, text, int) from public, anon, authenticated;

create function public._bord_stand_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._bord_seintje(new.toernooi_id, 'stand');
  return null;
end $$;
create trigger bord_stand after insert or update on public.toernooi_stand
  for each row execute function public._bord_stand_gewijzigd();

create function public._bord_toernooi_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._bord_seintje(new.id, 'toernooi');
  return null;
end $$;
create trigger bord_toernooi after update of naam, status, modus, borden, speelformat on public.toernooien
  for each row execute function public._bord_toernooi_gewijzigd();

create function public._bord_borden_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._bord_seintje(coalesce(new.toernooi_id, old.toernooi_id), 'bord', coalesce(new.nummer, old.nummer));
  return null;
end $$;
create trigger bord_borden after insert or update or delete on public.toernooi_borden
  for each row execute function public._bord_borden_gewijzigd();

create function public._bord_wedstrijd_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- alleen de tablet van dat bord (de oude en, na verplaatsen, de nieuwe)
  perform public._bord_seintje(new.toernooi_id, 'wedstrijd', new.bord);
  if tg_op = 'UPDATE' and old.bord is distinct from new.bord and old.bord is not null then
    perform public._bord_seintje(new.toernooi_id, 'wedstrijd', old.bord);
  end if;
  return null;
end $$;
create trigger bord_wedstrijd after insert or update on public.wedstrijden
  for each row execute function public._bord_wedstrijd_gewijzigd();

/* Een tablet die ontkoppeld of verhangen wordt, moet dat direct merken (ook als hij al ontkoppeld is). */
create function public._bord_apparaat_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.bord is distinct from new.bord or old.ontkoppeld_op is distinct from new.ontkoppeld_op or old.naam <> new.naam then
    begin
      perform realtime.send(jsonb_build_object('soort', 'apparaat'), 'wijziging', 'bord:' || new.kanaal, false);
    exception when others then null;
    end;
  end if;
  return null;
end $$;
create trigger bord_apparaat after update on public.bord_apparaten
  for each row execute function public._bord_apparaat_gewijzigd();

/* Openstaande (nog niet begonnen) tabletwedstrijden van een bord vervallen, bijv. als het bord handmatig wordt. */
create function public._bord_wedstrijden_vervallen(p_toernooi uuid, p_bord int, p_behalve text default null) returns void
language sql security definer set search_path = '' as $$
  update public.wedstrijden set status = 'geannuleerd', versie = versie + 1
  where toernooi_id = p_toernooi and bord = p_bord and status = 'klaar' and sleutel is distinct from p_behalve;
$$;
revoke execute on function public._bord_wedstrijden_vervallen(uuid, int, text) from public, anon, authenticated;

revoke execute on function public._bord_stand_gewijzigd() from public, anon, authenticated;
revoke execute on function public._bord_toernooi_gewijzigd() from public, anon, authenticated;
revoke execute on function public._bord_borden_gewijzigd() from public, anon, authenticated;
revoke execute on function public._bord_wedstrijd_gewijzigd() from public, anon, authenticated;
revoke execute on function public._bord_apparaat_gewijzigd() from public, anon, authenticated;

-- ============ BEHEER (organisator en medewerkers) ============
/* Koppelcode voor een bord (6 cijfers, 10 minuten geldig). */
create function public.koppelcode_maken(p_toernooi uuid, p_bord int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text; v_tot timestamptz;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  if p_bord is null or p_bord < 1 or p_bord > public._aantal_borden(p_toernooi) then
    raise exception 'Bord % bestaat niet in dit toernooi.', p_bord;
  end if;
  delete from public.bord_koppelcodes where verloopt_op < now() - interval '1 day';
  -- één geldige code per bord: een nieuwe code vervangt de vorige
  delete from public.bord_koppelcodes where toernooi_id = p_toernooi and bord = p_bord and gebruikt_op is null;
  for i in 1..20 loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    begin
      insert into public.bord_koppelcodes (code, toernooi_id, bord, aangemaakt_door)
      values (c, p_toernooi, p_bord, auth.uid()) returning verloopt_op into v_tot;
      return jsonb_build_object('code', c, 'verloopt_op', v_tot);
    exception when unique_violation then
      -- bezet: verlopen code opruimen en opnieuw proberen
      delete from public.bord_koppelcodes where code = c and (verloopt_op < now() or gebruikt_op is not null);
    end;
  end loop;
  raise exception 'Kon geen koppelcode maken, probeer het opnieuw.';
end $$;
grant execute on function public.koppelcode_maken(uuid, int) to authenticated;

create function public.apparaat_ontkoppelen(p_apparaat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_bord int;
begin
  select toernooi_id, bord into v_t, v_bord from public.bord_apparaten where id = p_apparaat and ontkoppeld_op is null;
  if v_t is null then raise exception 'Deze tablet is al ontkoppeld.'; end if;
  if not public.mag_bedienen(v_t) then raise exception 'Geen toegang tot dit toernooi'; end if;
  update public.bord_apparaten set ontkoppeld_op = now() where id = p_apparaat;
  if v_bord is not null then perform public._bord_wedstrijden_vervallen(v_t, v_bord); end if;
end $$;
grant execute on function public.apparaat_ontkoppelen(uuid) to authenticated;

/* Tablet naar een ander bord. Hangt daar al een tablet, dan wisselen ze van bord. */
create function public.apparaat_verhangen(p_apparaat uuid, p_bord int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_oud int; v_ander uuid;
begin
  select toernooi_id, bord into v_t, v_oud from public.bord_apparaten where id = p_apparaat and ontkoppeld_op is null;
  if v_t is null then raise exception 'Deze tablet is niet meer gekoppeld.'; end if;
  if not public.mag_bedienen(v_t) then raise exception 'Geen toegang tot dit toernooi'; end if;
  if p_bord is null or p_bord < 1 or p_bord > public._aantal_borden(v_t) then
    raise exception 'Bord % bestaat niet in dit toernooi.', p_bord;
  end if;
  if v_oud = p_bord then return; end if;
  select id into v_ander from public.bord_apparaten
  where toernooi_id = v_t and bord = p_bord and ontkoppeld_op is null and id <> p_apparaat;
  if v_ander is not null then update public.bord_apparaten set bord = null where id = v_ander; end if;
  update public.bord_apparaten set bord = p_bord where id = p_apparaat;
  if v_ander is not null then update public.bord_apparaten set bord = v_oud where id = v_ander; end if;
  -- klaargezette wedstrijden horen bij het bord, niet bij de tablet: die worden opnieuw klaargezet
  if v_oud is not null then perform public._bord_wedstrijden_vervallen(v_t, v_oud); end if;
  perform public._bord_wedstrijden_vervallen(v_t, p_bord);
end $$;
grant execute on function public.apparaat_verhangen(uuid, int) to authenticated;

create function public.apparaat_hernoemen(p_apparaat uuid, p_naam text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_naam text := btrim(coalesce(p_naam, ''));
begin
  select toernooi_id into v_t from public.bord_apparaten where id = p_apparaat and ontkoppeld_op is null;
  if v_t is null or not public.mag_bedienen(v_t) then raise exception 'Geen toegang tot deze tablet'; end if;
  if char_length(v_naam) not between 1 and 40 then raise exception 'Geef de tablet een naam van 1 tot 40 tekens.'; end if;
  update public.bord_apparaten set naam = v_naam where id = p_apparaat;
end $$;
grant execute on function public.apparaat_hernoemen(uuid, text) to authenticated;

/* Bord op tablet of handmatig zetten. Handmatig: de tablet toont dat, openstaande tabletwedstrijden vervallen. */
create function public.bord_modus_zetten(p_toernooi uuid, p_bord int, p_modus text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  if p_modus not in ('tablet', 'handmatig') then raise exception 'Onbekende modus'; end if;
  if p_bord is null or p_bord < 1 or p_bord > 64 then raise exception 'Ongeldig bord'; end if;
  insert into public.toernooi_borden (toernooi_id, nummer, modus) values (p_toernooi, p_bord, p_modus)
  on conflict (toernooi_id, nummer) do update set modus = excluded.modus;
  if p_modus = 'handmatig' then perform public._bord_wedstrijden_vervallen(p_toernooi, p_bord); end if;
end $$;
grant execute on function public.bord_modus_zetten(uuid, int, text) to authenticated;

-- ============ TABLET-API (alleen de service-rol, via /api/bord/*) ============
-- De route handler controleert niets zelf: hij geeft de sha256 van het token door en deze functies
-- bepalen welk apparaat, toernooi en bord dat is. Een tablet kan zo alleen zijn eigen bord bewerken.

/* Koppelen met een code: maakt het apparaat aan. Een tablet die al op dat bord hing, wordt ontkoppeld. */
create function public.bord_api_koppelen(p_code text, p_token_hash text, p_naam text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.bord_koppelcodes; v_id uuid; v_kanaal text; v_naam text := btrim(coalesce(p_naam, ''));
begin
  update public.bord_koppelcodes set gebruikt_op = now()
  where code = p_code and gebruikt_op is null and verloopt_op > now()
  returning * into c;
  if c.code is null then raise exception 'Deze code klopt niet of is verlopen. Vraag aan de wedstrijdtafel een nieuwe code.'; end if;
  if char_length(v_naam) not between 1 and 40 then v_naam := 'Tablet bord ' || c.bord; end if;
  update public.bord_apparaten set ontkoppeld_op = now()
  where toernooi_id = c.toernooi_id and bord = c.bord and ontkoppeld_op is null;
  insert into public.bord_apparaten (toernooi_id, bord, naam, token_hash, laatst_gezien)
  values (c.toernooi_id, c.bord, v_naam, p_token_hash, now())
  returning id, kanaal into v_id, v_kanaal;
  return jsonb_build_object('apparaat', v_id, 'kanaal', v_kanaal, 'bord', c.bord, 'toernooi', c.toernooi_id);
end $$;

/* Alles wat een tablet nodig heeft om zijn bord te tonen. Werkt ook "laatst gezien" en de status bij.
   null = token onbekend of ontkoppeld. */
create function public.bord_api_ophalen(p_token_hash text, p_status jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; t public.toernooien; v_stand jsonb; v_versie int;
begin
  select * into a from public.bord_apparaten where token_hash = p_token_hash and ontkoppeld_op is null;
  if a.id is null then return null; end if;
  update public.bord_apparaten
  set laatst_gezien = now(), status = case when p_status is null then status else p_status end
  where id = a.id;
  select * into t from public.toernooien where id = a.toernooi_id;
  select s.stand, s.versie into v_stand, v_versie from public.toernooi_stand s where s.toernooi_id = t.id;
  return jsonb_build_object(
    'apparaat', jsonb_build_object('id', a.id, 'naam', a.naam, 'bord', a.bord, 'kanaal', a.kanaal),
    'toernooi', jsonb_build_object('id', t.id, 'naam', t.naam, 'status', t.status, 'type', t.type, 'modus', t.modus,
                                   'speelformat', t.speelformat, 'datum', t.datum),
    'bord_modus', case when a.bord is null then null else public._bord_modus(t.id, a.bord) end,
    'stand', v_stand,
    'versie', v_versie,
    -- namen van de spelers van elk koppel (voor de tellerkeuze en de werpvolgorde)
    'personen', coalesce((
      select jsonb_object_agg(l.persoon_id, p.naam)
      from public.inschrijving_leden l join public.personen p on p.id = l.persoon_id
      where l.toernooi_id = t.id and l.actief_tot is null), '{}'::jsonb),
    'wedstrijd', (
      select to_jsonb(w) - 'gecorrigeerd_door'
      from public.wedstrijden w
      where w.toernooi_id = t.id and w.bord = a.bord and w.status in ('klaar', 'bezig', 'uitgespeeld')
      order by w.aangemaakt_op desc limit 1)
  );
end $$;

/* De wedstrijd die volgens de stand nu op het bord van deze tablet staat klaarzetten (de route handler
   berekent die met @dart/logica). p_sleutel null = er staat niets: openstaande wedstrijden vervallen.
   Geeft de rij terug (bestaand of nieuw). */
create function public.bord_api_klaarzetten(p_token_hash text, p_sleutel text, p_a text, p_b text, p_format jsonb, p_teller text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden; v_type text;
begin
  select * into a from public.bord_apparaten where token_hash = p_token_hash and ontkoppeld_op is null;
  if a.id is null or a.bord is null then return null; end if;
  if public._bord_modus(a.toernooi_id, a.bord) <> 'tablet' then
    perform public._bord_wedstrijden_vervallen(a.toernooi_id, a.bord);
    return null;
  end if;
  perform public._bord_wedstrijden_vervallen(a.toernooi_id, a.bord, p_sleutel);
  if p_sleutel is null then return null; end if;

  select * into w from public.wedstrijden
  where toernooi_id = a.toernooi_id and sleutel = p_sleutel and status <> 'geannuleerd';
  if w.id is not null and w.status = 'klaar'
     and (w.deelnemer_a <> p_a or w.deelnemer_b <> p_b or w.bord is distinct from a.bord) then
    -- de wedstrijdtafel heeft iets veranderd (andere spelers of ander bord): opnieuw klaarzetten
    update public.wedstrijden set status = 'geannuleerd', versie = versie + 1 where id = w.id;
    w := null;
  end if;
  if w.id is null then
    insert into public.wedstrijden (toernooi_id, sleutel, bord, deelnemer_a, deelnemer_b, format, teller_deelnemer, apparaat_id)
    values (a.toernooi_id, p_sleutel, a.bord, p_a, p_b, p_format, p_teller, a.id)
    on conflict (toernooi_id, sleutel) where status <> 'geannuleerd' do nothing
    returning * into w;
    if w.id is null then
      select * into w from public.wedstrijden where toernooi_id = a.toernooi_id and sleutel = p_sleutel and status <> 'geannuleerd';
    else
      select type into v_type from public.toernooien where id = a.toernooi_id;
      if v_type = 'koppels' then
        insert into public.wedstrijd_spelers (wedstrijd_id, deelnemer, persoon_id)
        select w.id, l.inschrijving_id::text, l.persoon_id from public.inschrijving_leden l
        where l.inschrijving_id::text in (p_a, p_b) and l.actief_tot is null
        on conflict do nothing;
      else
        insert into public.wedstrijd_spelers (wedstrijd_id, deelnemer, persoon_id)
        select w.id, p.id::text, p.id from public.personen p where p.id::text in (p_a, p_b)
        on conflict do nothing;
      end if;
    end if;
  elsif w.status = 'klaar' and (w.teller_deelnemer is distinct from p_teller or w.format <> p_format) then
    -- teller of format aangepast aan de wedstrijdtafel; een gekozen tellerspeler blijft alleen als die nog klopt
    update public.wedstrijden
    set teller_deelnemer = p_teller, format = p_format, versie = versie + 1,
        teller_persoon = case when teller_deelnemer is distinct from p_teller then null else teller_persoon end
    where id = w.id returning * into w;
  end if;
  return to_jsonb(w) - 'gecorrigeerd_door';
end $$;

/* Koppels: welke speler van het tellende koppel telt. Alleen voor een wedstrijd op het eigen bord. */
create function public.bord_api_teller(p_token_hash text, p_wedstrijd uuid, p_persoon uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden;
begin
  select * into a from public.bord_apparaten where token_hash = p_token_hash and ontkoppeld_op is null;
  if a.id is null then raise exception 'Deze tablet is niet (meer) gekoppeld.'; end if;
  select * into w from public.wedstrijden where id = p_wedstrijd;
  if w.id is null or w.toernooi_id <> a.toernooi_id or w.bord is distinct from a.bord then
    raise exception 'Deze wedstrijd hoort niet bij dit bord.' using errcode = '42501';
  end if;
  if w.status not in ('klaar', 'bezig') then raise exception 'Deze wedstrijd is al afgelopen.'; end if;
  if p_persoon is not null and not exists (
       select 1 from public.inschrijving_leden l
       where l.inschrijving_id::text = w.teller_deelnemer and l.persoon_id = p_persoon and l.actief_tot is null) then
    raise exception 'Deze speler hoort niet bij het tellende koppel.';
  end if;
  update public.wedstrijden set teller_persoon = p_persoon, versie = versie + 1 where id = w.id returning * into w;
  return to_jsonb(w) - 'gecorrigeerd_door';
end $$;

/* De tablet ontkoppelt zichzelf (menu op de tablet). */
create function public.bord_api_ontkoppelen(p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten;
begin
  update public.bord_apparaten set ontkoppeld_op = now()
  where token_hash = p_token_hash and ontkoppeld_op is null returning * into a;
  if a.id is not null and a.bord is not null then perform public._bord_wedstrijden_vervallen(a.toernooi_id, a.bord); end if;
end $$;

revoke execute on function public.bord_api_koppelen(text, text, text) from public, anon, authenticated;
revoke execute on function public.bord_api_ontkoppelen(text) from public, anon, authenticated;
grant execute on function public.bord_api_ontkoppelen(text) to service_role;
revoke execute on function public.bord_api_ophalen(text, jsonb) from public, anon, authenticated;
revoke execute on function public.bord_api_klaarzetten(text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.bord_api_teller(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.bord_api_koppelen(text, text, text) to service_role;
grant execute on function public.bord_api_ophalen(text, jsonb) to service_role;
grant execute on function public.bord_api_klaarzetten(text, text, text, text, jsonb, text) to service_role;
grant execute on function public.bord_api_teller(text, uuid, uuid) to service_role;
