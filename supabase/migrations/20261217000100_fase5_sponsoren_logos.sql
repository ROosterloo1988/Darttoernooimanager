-- Fase 5: sponsoren en logo's
--
-- Logo's (organisatielogo en sponsorlogo's) staan in de openbare opslagbucket "logos", in een map per organisator:
-- logos/<profiel-id>/<bestand>. Iedereen kan ze bekijken (publieksscherm en inschrijfpagina zijn openbaar),
-- alleen de organisator zelf kan in zijn eigen map uploaden, vervangen en verwijderen.
-- Elke organisator heeft een sponsorbibliotheek; per toernooi kiest hij welke sponsoren getoond worden en
-- eventueel één hoofdsponsor. De scherminstellingen (sponsorbalk, sponsorscherm, thema) staan in toernooien.scherm.

/* ---------- opslag ---------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 2097152, array['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "logos uploaden in eigen map" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_actief());
create policy "logos wijzigen in eigen map" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_actief());
create policy "logos verwijderen uit eigen map" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "eigen logos zien" on storage.objects for select to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text);

-- het pad moet in de eigen map liggen
alter table public.profielen add constraint profielen_logo_pad_eigen_map
  check (logo_pad is null or logo_pad like id::text || '/%');

/* ---------- sponsorbibliotheek ---------- */
create table public.sponsoren (
  id uuid primary key default gen_random_uuid(),
  eigenaar_id uuid not null references public.profielen (id) on delete cascade,
  naam text not null check (length(trim(naam)) between 1 and 120),
  website text check (website is null or (website ~* '^https?://[^\s]+$' and length(website) <= 300)),
  logo_pad text not null,
  aangemaakt_op timestamptz not null default now(),
  constraint sponsoren_logo_eigen_map check (logo_pad like eigenaar_id::text || '/%')
);
create index sponsoren_eigenaar_idx on public.sponsoren (eigenaar_id, naam);
alter table public.sponsoren enable row level security;
create policy "sponsoren lezen" on public.sponsoren for select to authenticated
  using (eigenaar_id = auth.uid() or public.is_beheerder());
create policy "sponsoren toevoegen" on public.sponsoren for insert to authenticated
  with check (eigenaar_id = auth.uid() and public.is_actief());
create policy "sponsoren wijzigen" on public.sponsoren for update to authenticated
  using (eigenaar_id = auth.uid() and public.is_actief()) with check (eigenaar_id = auth.uid());
create policy "sponsoren verwijderen" on public.sponsoren for delete to authenticated
  using (eigenaar_id = auth.uid());

/* ---------- sponsoren per toernooi ---------- */
create table public.toernooi_sponsoren (
  toernooi_id uuid not null references public.toernooien (id) on delete cascade,
  sponsor_id uuid not null references public.sponsoren (id) on delete cascade,
  hoofdsponsor boolean not null default false,
  volgorde int not null default 0,
  primary key (toernooi_id, sponsor_id)
);
create unique index toernooi_sponsoren_een_hoofdsponsor on public.toernooi_sponsoren (toernooi_id) where hoofdsponsor;
create index toernooi_sponsoren_sponsor_idx on public.toernooi_sponsoren (sponsor_id);
alter table public.toernooi_sponsoren enable row level security;

create function public._eigen_sponsor(t uuid, s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_eigenaar(t) and exists (
    select 1 from public.sponsoren sp join public.toernooien tt on tt.id = t
    where sp.id = s and sp.eigenaar_id = tt.eigenaar_id)
$$;
create policy "toernooisponsoren lezen" on public.toernooi_sponsoren for select to authenticated
  using (public.mag_bedienen(toernooi_id));
-- medewerkers zien de sponsoren die bij hun toernooi gekozen zijn (niet de hele bibliotheek)
create policy "gekozen sponsoren lezen" on public.sponsoren for select to authenticated
  using (exists (select 1 from public.toernooi_sponsoren ts where ts.sponsor_id = id and public.mag_bedienen(ts.toernooi_id)));
create policy "toernooisponsoren toevoegen" on public.toernooi_sponsoren for insert to authenticated
  with check (public._eigen_sponsor(toernooi_id, sponsor_id));
create policy "toernooisponsoren wijzigen" on public.toernooi_sponsoren for update to authenticated
  using (public.is_eigenaar(toernooi_id)) with check (public._eigen_sponsor(toernooi_id, sponsor_id));
create policy "toernooisponsoren verwijderen" on public.toernooi_sponsoren for delete to authenticated
  using (public.is_eigenaar(toernooi_id));

/* Sponsorkeuze van een toernooi in één keer vastleggen (lijst in volgorde, plus hoofdsponsor of null). */
create function public.toernooi_sponsoren_zetten(p_toernooi uuid, p_sponsoren uuid[], p_hoofdsponsor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare eig uuid; k int;
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Alleen de organisator kan de sponsoren kiezen'; end if;
  select eigenaar_id into eig from public.toernooien where id = p_toernooi;
  if exists (select 1 from unnest(coalesce(p_sponsoren, '{}')) s
             where not exists (select 1 from public.sponsoren sp where sp.id = s and sp.eigenaar_id = eig)) then
    raise exception 'Onbekende sponsor';
  end if;
  if p_hoofdsponsor is not null and not (p_hoofdsponsor = any(coalesce(p_sponsoren, '{}'))) then
    raise exception 'De hoofdsponsor moet ook als sponsor gekozen zijn';
  end if;
  delete from public.toernooi_sponsoren where toernooi_id = p_toernooi;
  for k in 1 .. coalesce(array_length(p_sponsoren, 1), 0) loop
    insert into public.toernooi_sponsoren (toernooi_id, sponsor_id, hoofdsponsor, volgorde)
      values (p_toernooi, p_sponsoren[k], p_sponsoren[k] = p_hoofdsponsor, k)
      on conflict do nothing;
  end loop;
  perform public._scherm_seintje(p_toernooi, 'sponsoren');
end $$;
grant execute on function public.toernooi_sponsoren_zetten(uuid, uuid[], uuid) to authenticated;

/* ---------- scherminstellingen ---------- */
-- Nieuwe sleutels (alle optioneel, het scherm vult ontbrekende aan met standaardwaarden):
--   sponsorbalk (bool), sponsorbalk_stijl ('wisselen'|'schuiven'), sponsorscherm (bool),
--   sponsorscherm_elke (1-10 wissels), sponsorscherm_duur (3-120 s), thema ('donker'|'blauw'|'groen'|'rood'),
--   accent (#rrggbb, kleur van de toernooinaam)
create function public._scherm_geldig(s jsonb) returns boolean language sql immutable as $$
  select coalesce(
    jsonb_typeof(s) = 'object'
    and jsonb_typeof(s -> 'wisseltijd') = 'number' and (s ->> 'wisseltijd')::numeric between 5 and 300
    and jsonb_typeof(s -> 'nu_en_straks') = 'boolean'
    and (not s ? 'sponsorbalk' or jsonb_typeof(s -> 'sponsorbalk') = 'boolean')
    and (not s ? 'sponsorbalk_stijl' or s ->> 'sponsorbalk_stijl' in ('wisselen', 'schuiven'))
    and (not s ? 'sponsorscherm' or jsonb_typeof(s -> 'sponsorscherm') = 'boolean')
    and (not s ? 'sponsorscherm_elke' or (jsonb_typeof(s -> 'sponsorscherm_elke') = 'number'
         and (s ->> 'sponsorscherm_elke')::numeric between 1 and 10))
    and (not s ? 'sponsorscherm_duur' or (jsonb_typeof(s -> 'sponsorscherm_duur') = 'number'
         and (s ->> 'sponsorscherm_duur')::numeric between 3 and 120))
    and (not s ? 'thema' or s ->> 'thema' in ('donker', 'blauw', 'groen', 'rood'))
    and (not s ? 'accent' or s ->> 'accent' ~ '^#[0-9a-fA-F]{6}$'),
  false)
$$;
alter table public.toernooien drop constraint toernooien_scherm_geldig;
alter table public.toernooien add constraint toernooien_scherm_geldig check (public._scherm_geldig(scherm));
alter table public.toernooien alter column scherm set default
  '{"wisseltijd":20,"nu_en_straks":true,"sponsorbalk":true,"sponsorbalk_stijl":"wisselen","sponsorscherm":true,"sponsorscherm_elke":3,"sponsorscherm_duur":10,"thema":"donker","accent":"#ffffff"}';
update public.toernooien set scherm =
  '{"sponsorbalk":true,"sponsorbalk_stijl":"wisselen","sponsorscherm":true,"sponsorscherm_elke":3,"sponsorscherm_duur":10,"thema":"donker","accent":"#ffffff"}'::jsonb || scherm;

/* ---------- publieksscherm: nu met logo en sponsoren ---------- */
create or replace function public.scherm_ophalen(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'naam', t.naam,
    'datum', t.datum,
    'locatie', t.locatie,
    'status', t.status,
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

-- logo of naam van een sponsor of de organisatie gewijzigd: lopende schermen van die organisator bijwerken
create function public._scherm_sponsor_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  for t in select ts.toernooi_id from public.toernooi_sponsoren ts where ts.sponsor_id = coalesce(new.id, old.id) loop
    perform public._scherm_seintje(t, 'sponsoren');
  end loop;
  return null;
end $$;
create trigger scherm_sponsor after update on public.sponsoren
  for each row execute function public._scherm_sponsor_gewijzigd();

create function public._scherm_profiel_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  if old.logo_pad is not distinct from new.logo_pad and old.organisatie_naam = new.organisatie_naam and old.naam = new.naam then
    return null;
  end if;
  for t in select id from public.toernooien where eigenaar_id = new.id and status <> 'afgerond' loop
    perform public._scherm_seintje(t, 'toernooi');
  end loop;
  return null;
end $$;
create trigger scherm_profiel after update on public.profielen
  for each row execute function public._scherm_profiel_gewijzigd();

-- (verwijderen van een sponsor haalt hem via cascade uit toernooi_sponsoren; dat geeft een seintje)
create function public._scherm_toernooisponsor_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._scherm_seintje(coalesce(new.toernooi_id, old.toernooi_id), 'sponsoren');
  return null;
end $$;
create trigger scherm_toernooisponsor after delete on public.toernooi_sponsoren
  for each row execute function public._scherm_toernooisponsor_gewijzigd();
