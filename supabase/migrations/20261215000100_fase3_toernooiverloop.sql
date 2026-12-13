-- Fase 3: toernooiverloop (wedstrijdtafel)
--
-- De stand van een toernooi (poules, eindstanden, knock-out, borden, tellers) staat als één JSON-document
-- in toernooi_stand.stand, in exact hetzelfde formaat als de offline app (v1). Elke wijziging verhoogt
-- `versie`; een apparaat dat met een verouderde versie opslaat krijgt de actuele stand terug en voert
-- zijn actie daarop opnieuw uit. Zo kunnen meerdere tablets tegelijk bedienen.
-- Elke stap wordt bewaard in toernooi_stappen, zodat ongedaan maken en opnieuw doen werkt voor alle apparaten.

create table public.toernooi_stappen (
  id bigint generated always as identity primary key,
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  label text not null,
  voor jsonb not null,                 -- stand vóór deze stap
  na jsonb,                            -- stand ná deze stap, alleen bewaard zolang de stap ongedaan is gemaakt
  ongedaan boolean not null default false,
  door uuid references public.profielen (id) on delete set null,
  op timestamptz not null default now()
);
create index toernooi_stappen_toernooi_idx on public.toernooi_stappen (toernooi_id, id desc);
alter table public.toernooi_stappen enable row level security;
create policy "stappen lezen" on public.toernooi_stappen for select to authenticated
  using (public.mag_bedienen(toernooi_id));

-- De stand wordt alleen nog via de functies hieronder geschreven (versiebeheer en stappen).
drop policy "stand schrijven" on public.toernooi_stand;
drop policy "stand bijwerken" on public.toernooi_stand;

alter publication supabase_realtime add table public.toernooi_stand;

create function public._stand_vergrendelen(p_toernooi uuid) returns public.toernooi_stand
language plpgsql security definer set search_path = public as $$
declare s public.toernooi_stand;
begin
  insert into public.toernooi_stand (toernooi_id) values (p_toernooi) on conflict do nothing;
  select * into s from public.toernooi_stand where toernooi_id = p_toernooi for update;
  return s;
end $$;

create function public._stand_geldig(p jsonb) returns boolean language sql immutable as $$
  select p = '{}'::jsonb or (
    jsonb_typeof(p) = 'object' and p ->> 'v' = '1'
    and jsonb_typeof(p -> 'players') = 'array'
    and p ->> 'phase' in ('register', 'pools', 'poolplay', 'knockout')
    and jsonb_typeof(p -> 'settings') = 'object'
  )
$$;

create function public._stap_vastleggen(p_toernooi uuid, p_label text, p_voor jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.toernooi_stappen where toernooi_id = p_toernooi and ongedaan;      -- nieuwe stap wist "opnieuw"
  insert into public.toernooi_stappen (toernooi_id, label, voor, door)
    values (p_toernooi, left(coalesce(nullif(trim(p_label), ''), 'Wijziging'), 200), p_voor, auth.uid());
  delete from public.toernooi_stappen where toernooi_id = p_toernooi and id not in (
    select id from public.toernooi_stappen where toernooi_id = p_toernooi order by id desc limit 60);
end $$;

revoke execute on function public._stand_vergrendelen(uuid), public._stap_vastleggen(uuid, text, jsonb)
  from public, anon, authenticated;

/* Stand opslaan. Geeft {ok, versie} terug, of bij een verouderde versie {ok:false, versie, stand}. */
create function public.stand_opslaan(p_toernooi uuid, p_versie int, p_stand jsonb, p_label text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.toernooi_stand;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  if not public._stand_geldig(p_stand) then raise exception 'Ongeldige toernooistand'; end if;
  if octet_length(p_stand::text) > 3000000 then raise exception 'Toernooistand is te groot'; end if;
  s := public._stand_vergrendelen(p_toernooi);
  if s.versie <> p_versie then
    return jsonb_build_object('ok', false, 'versie', s.versie, 'stand', s.stand);
  end if;
  perform public._stap_vastleggen(p_toernooi, p_label, s.stand);
  update public.toernooi_stand set stand = p_stand, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = p_toernooi;
  return jsonb_build_object('ok', true, 'versie', s.versie + 1);
end $$;

/* Laatste stap ongedaan maken (voor alle apparaten). */
create function public.stand_ongedaan(p_toernooi uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.toernooi_stand; st public.toernooi_stappen;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  s := public._stand_vergrendelen(p_toernooi);
  select * into st from public.toernooi_stappen where toernooi_id = p_toernooi and not ongedaan order by id desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'melding', 'Niets om ongedaan te maken'); end if;
  update public.toernooi_stappen set ongedaan = true, na = s.stand where id = st.id;
  update public.toernooi_stand set stand = st.voor, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = p_toernooi;
  return jsonb_build_object('ok', true, 'versie', s.versie + 1, 'stand', st.voor, 'label', st.label);
end $$;

/* De laatst ongedaan gemaakte stap opnieuw uitvoeren. */
create function public.stand_opnieuw(p_toernooi uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.toernooi_stand; st public.toernooi_stappen;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  s := public._stand_vergrendelen(p_toernooi);
  select * into st from public.toernooi_stappen where toernooi_id = p_toernooi and ongedaan order by id asc limit 1;
  if not found then return jsonb_build_object('ok', false, 'melding', 'Niets om opnieuw te doen'); end if;
  update public.toernooi_stappen set ongedaan = false, na = null, voor = s.stand where id = st.id;
  update public.toernooi_stand set stand = st.na, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = p_toernooi;
  return jsonb_build_object('ok', true, 'versie', s.versie + 1, 'stand', st.na, 'label', st.label);
end $$;

/* Inschrijving sluiten: de stand begint met precies de spelers die aanwezig zijn (ingecheckt).
   Instellingen komen uit het toernooi (borden, doorgang, best of). Het toernooi gaat op 'bezig'. */
create function public.toernooi_starten(p_toernooi uuid, p_versie int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.toernooi_stand; t public.toernooien; spelers jsonb; n int; nieuw jsonb; minuten int;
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
  select coalesce(jsonb_agg(jsonb_build_object('id', i.persoon_id::text, 'name', p.naam) order by i.aanwezig_op, p.naam), '[]'::jsonb), count(*)
    into spelers, n
    from public.inschrijvingen i join public.personen p on p.id = i.persoon_id
    where i.toernooi_id = p_toernooi and i.status = 'aangemeld' and i.aanwezig_op is not null;
  if n < 4 then raise exception 'Minimaal 4 aanwezige spelers nodig (nu %). Check eerst spelers in.', n; end if;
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

/* Toernooi afronden: eindresultaten vastleggen voor de historie en de status op 'afgerond' zetten.
   Opnieuw aanroepen (na een correctie) vervangt de resultaten. Alleen spelers die in dit toernooi
   ingeschreven staan worden opgeslagen. */
create function public.toernooi_afronden(p_toernooi uuid, p_resultaten jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.mag_bedienen(p_toernooi) then raise exception 'Geen toegang tot dit toernooi'; end if;
  if jsonb_typeof(p_resultaten) <> 'array' then raise exception 'Ongeldige resultaten'; end if;
  delete from public.toernooi_resultaten where toernooi_id = p_toernooi;
  insert into public.toernooi_resultaten (toernooi_id, persoon_id, poule, poule_bord, poule_plek, ronde, bereikt, eindplaats)
  select p_toernooi, i.persoon_id,
         left(r ->> 'poule', 10), (r ->> 'poule_bord')::int, (r ->> 'poule_plek')::int,
         case when r ->> 'ronde' in ('WR', 'VR') then r ->> 'ronde' end,
         left(r ->> 'bereikt', 40), (r ->> 'eindplaats')::int
  from jsonb_array_elements(p_resultaten) r
  join public.inschrijvingen i on i.toernooi_id = p_toernooi and i.persoon_id::text = r ->> 'pid';
  get diagnostics n = row_count;
  update public.toernooien set status = 'afgerond' where id = p_toernooi;
  return n;
end $$;

revoke execute on function public.stand_opslaan(uuid, int, jsonb, text), public.stand_ongedaan(uuid),
  public.stand_opnieuw(uuid), public.toernooi_starten(uuid, int), public.toernooi_afronden(uuid, jsonb) from public, anon;
grant execute on function public.stand_opslaan(uuid, int, jsonb, text), public.stand_ongedaan(uuid),
  public.stand_opnieuw(uuid), public.toernooi_starten(uuid, int), public.toernooi_afronden(uuid, jsonb) to authenticated;
