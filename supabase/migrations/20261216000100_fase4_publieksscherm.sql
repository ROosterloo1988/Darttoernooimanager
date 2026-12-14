-- Fase 4: publieksscherm (tv/beamer in de zaal)
--
-- Het scherm is openbaar (geen login) en alleen te openen met de moeilijk te raden schermcode van het toernooi.
-- Het leest alles via de functie scherm_ophalen; de tabellen zelf blijven afgeschermd voor anonieme bezoekers.
-- Bij elke wijziging van de stand of van de toernooigegevens stuurt de database een realtime-signaal op het
-- (openbare) kanaal "scherm:<schermcode>"; het scherm haalt dan de nieuwe stand op.

alter table public.toernooien
  add column scherm jsonb not null default '{"wisseltijd":20,"nu_en_straks":true}';

alter table public.toernooien add constraint toernooien_scherm_geldig check (coalesce(
  jsonb_typeof(scherm) = 'object'
  and jsonb_typeof(scherm -> 'wisseltijd') = 'number'
  and (scherm ->> 'wisseltijd')::numeric between 5 and 300
  and jsonb_typeof(scherm -> 'nu_en_straks') = 'boolean', false)
);

/* Alles wat het publieksscherm nodig heeft, op schermcode. Leeg resultaat bij een onbekende code. */
create function public.scherm_ophalen(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'naam', t.naam,
    'datum', t.datum,
    'locatie', t.locatie,
    'status', t.status,
    'organisatie', coalesce(nullif(p.organisatie_naam, ''), p.naam),
    'scherm', t.scherm,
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
grant execute on function public.scherm_ophalen(text) to anon, authenticated;

/* Realtime-signaal naar het publieksscherm. Een fout hierin mag een wijziging nooit tegenhouden. */
create function public._scherm_seintje(p_toernooi uuid, p_soort text) returns void
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  select schermcode into c from public.toernooien where id = p_toernooi;
  if c is null then return; end if;
  perform realtime.send(jsonb_build_object('soort', p_soort), 'wijziging', 'scherm:' || c, false);
exception when others then
  null;
end $$;
revoke execute on function public._scherm_seintje(uuid, text) from public, anon, authenticated;

create function public._scherm_stand_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._scherm_seintje(new.toernooi_id, 'stand');
  return null;
end $$;
create trigger scherm_stand after insert or update on public.toernooi_stand
  for each row execute function public._scherm_stand_gewijzigd();

create function public._scherm_toernooi_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.schermcode <> new.schermcode then
    -- oude link werkt niet meer: laat het oude scherm dat direct merken
    begin
      perform realtime.send(jsonb_build_object('soort', 'code'), 'wijziging', 'scherm:' || old.schermcode, false);
    exception when others then null;
    end;
  end if;
  perform public._scherm_seintje(new.id, 'toernooi');
  return null;
end $$;
create trigger scherm_toernooi after update of naam, datum, locatie, status, scherm, schermcode on public.toernooien
  for each row execute function public._scherm_toernooi_gewijzigd();

create function public._scherm_inschrijving_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- het welkomstscherm toont het aantal aanwezigen; andere wijzigingen (betaald, e-mail) doen er niet toe
  if (tg_op = 'UPDATE' and old.aanwezig_op is not distinct from new.aanwezig_op and old.status = new.status) then
    return null;
  end if;
  perform public._scherm_seintje(coalesce(new.toernooi_id, old.toernooi_id), 'aanwezig');
  return null;
end $$;
create trigger scherm_inschrijving after insert or update or delete on public.inschrijvingen
  for each row execute function public._scherm_inschrijving_gewijzigd();

/* Nieuwe schermcode (de oude link werkt daarna niet meer). Alleen de eigenaar. */
create function public.schermcode_vernieuwen(p_toernooi uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Alleen de organisator kan de schermlink vernieuwen'; end if;
  update public.toernooien set schermcode = c where id = p_toernooi;
  return c;
end $$;
grant execute on function public.schermcode_vernieuwen(uuid) to authenticated;
