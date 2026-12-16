-- v2 fase 8: live meekijken op /live/<livecode> (zonder login) en "Live borden" op het publieksscherm.
-- Alleen additief. Standaard staat live meekijken uit (live_openbaar = false): dan geeft live_ophalen niets.
--
-- Verkeer: kijkers lezen één keer alles (live_ophalen) en krijgen daarna kleine berichten via broadcast:
--  - "bord" (de stand van één bord, gebundeld tot ~1 per seconde per bord) stuurt de web-app via live_sturen;
--  - "wijziging" (stand of wedstrijdstatus veranderd) sturen de triggers hieronder; kijkers halen dan opnieuw op.
-- Zo lezen honderden kijkers de database niet bij elke beurt.

alter table public.toernooien
  add column live_openbaar boolean not null default false,
  add column livecode text unique
    constraint toernooien_livecode_vorm check (livecode ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$');

/* Nieuwe livecode: 6 tekens zonder 0/O, 1/I/L (zoals de schermcode), uniek. */
create function public._nieuwe_livecode() returns text
language plpgsql set search_path = '' as $$
declare tekens constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; b bytea;
begin
  loop
    b := extensions.gen_random_bytes(6);
    c := '';
    for k in 0..5 loop c := c || substr(tekens, 1 + (get_byte(b, k) % length(tekens)), 1); end loop;
    exit when not exists (select 1 from public.toernooien where livecode = c);
  end loop;
  return c;
end $$;
revoke execute on function public._nieuwe_livecode() from public, anon, authenticated;

/* Live meekijken aan/uit (alleen de eigenaar). p_nieuw: nieuwe code, de oude link werkt dan niet meer. */
create function public.live_zetten(p_toernooi uuid, p_aan boolean, p_nieuw boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Alleen de organisator kan live meekijken aan- of uitzetten.' using errcode = '42501'; end if;
  update public.toernooien
  set live_openbaar = p_aan,
      livecode = case when livecode is null or p_nieuw then public._nieuwe_livecode() else livecode end
  where id = p_toernooi
  returning livecode into c;
  return c;
end $$;
revoke execute on function public.live_zetten(uuid, boolean, boolean) from public, anon;
grant execute on function public.live_zetten(uuid, boolean, boolean) to authenticated;

/* Eén wedstrijd voor kijkers: alleen geldige beurten, zonder ids van tablets of apparaten. */
create function public._live_wedstrijd(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', w.id, 'bord', w.bord, 'sleutel', w.sleutel, 'a', w.deelnemer_a, 'b', w.deelnemer_b,
    'format', w.format, 'begint', w.begint, 'status', w.status, 'winnaar', w.winnaar,
    'legs', coalesce((select jsonb_agg(jsonb_build_object('set', l.set_nr, 'leg', l.leg_nr, 'startspelers', l.startspelers)
                                       order by l.set_nr, l.leg_nr)
                      from public.wedstrijd_legs l where l.wedstrijd_id = w.id
                        and l.startspelers is not null and l.startspelers <> '{}'::jsonb), '[]'::jsonb),
    'beurten', coalesce((select jsonb_agg(jsonb_build_object(
                           'set', b.set_nr, 'leg', b.leg_nr, 'nr', b.volgnr, 'deelnemer', b.deelnemer,
                           'persoon', b.persoon_id, 'score', b.score, 'darts', b.darts, 'dubbel', b.darts_op_dubbel)
                           order by b.set_nr, b.leg_nr, b.volgnr)
                         from public.beurten b where b.wedstrijd_id = w.id and not b.ongedaan), '[]'::jsonb))
  from public.wedstrijden w where w.id = p_id
$$;
revoke execute on function public._live_wedstrijd(uuid) from public, anon, authenticated;

/* Wedstrijden die nu op een bord staan (klaargezet, bezig of uitgespeeld en nog niet bevestigd). */
create function public._live_borden(p_toernooi uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public._live_wedstrijd(w.id) order by w.bord), '[]'::jsonb)
  from public.wedstrijden w
  where w.toernooi_id = p_toernooi and w.bord is not null and w.status in ('klaar', 'bezig', 'uitgespeeld')
$$;
revoke execute on function public._live_borden(uuid) from public, anon, authenticated;

/* Namen van de spelers van koppels (wie er gooit); bij enkel staan de namen al in de stand. */
create function public._live_personen(p_toernooi uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.id, p.naam), '{}'::jsonb)
  from (select distinct l.persoon_id from public.inschrijving_leden l where l.toernooi_id = p_toernooi) x
  join public.personen p on p.id = x.persoon_id
$$;
revoke execute on function public._live_personen(uuid) from public, anon, authenticated;

/* Alles voor de livepagina, op livecode (hoofdletters). Leeg resultaat als live meekijken uit staat. */
create function public.live_ophalen(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'naam', t.naam, 'datum', t.datum, 'locatie', t.locatie, 'status', t.status, 'type', t.type,
    'organisatie', coalesce(nullif(p.organisatie_naam, ''), p.naam), 'logo', p.logo_pad,
    'livecode', t.livecode,
    'versie', coalesce(s.versie, 0),
    'stand', coalesce(s.stand, '{}'::jsonb),
    'borden', public._live_borden(t.id),
    'personen', public._live_personen(t.id),
    'statistieken', coalesce((
      select jsonb_agg(jsonb_build_object(
        'wedstrijd_id', st.wedstrijd_id, 'deelnemer', st.deelnemer, 'persoon', st.persoon_id,
        'punten', st.punten, 'darts', st.darts, 'first9_punten', st.first9_punten, 'first9_darts', st.first9_darts,
        'n180', st.n180, 'n140', st.n140, 'n100', st.n100, 'hoogste_finish', st.hoogste_finish,
        'checkouts', st.checkouts, 'darts_op_dubbel', st.darts_op_dubbel, 'kortste_leg', st.kortste_leg,
        'legs_gewonnen', st.legs_gewonnen))
      from public.wedstrijd_statistieken st join public.wedstrijden w on w.id = st.wedstrijd_id
      where st.toernooi_id = t.id and w.status = 'bevestigd'), '[]'::jsonb)
  )
  from public.toernooien t
  join public.profielen p on p.id = t.eigenaar_id and p.geblokkeerd_op is null
  left join public.toernooi_stand s on s.toernooi_id = t.id
  where t.live_openbaar and t.livecode = upper(p_code)
$$;
grant execute on function public.live_ophalen(text) to anon, authenticated;

/* Eén wedstrijd met alle beurten (detail op de livepagina). Alleen als hij bij dit livetoernooi hoort. */
create function public.live_wedstrijd(p_code text, p_wedstrijd uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public._live_wedstrijd(w.id)
  from public.wedstrijden w join public.toernooien t on t.id = w.toernooi_id
  where w.id = p_wedstrijd and t.live_openbaar and t.livecode = upper(p_code)
$$;
grant execute on function public.live_wedstrijd(text, uuid) to anon, authenticated;

/* Publieksscherm: zoals in v2-fase 2, plus de borden (voor "Live borden") en de livecode (voor de QR-code). */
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
    'stand', coalesce(s.stand, '{}'::jsonb),
    'borden', public._live_borden(t.id),
    'personen', public._live_personen(t.id),
    'livecode', case when t.live_openbaar then t.livecode end
  )
  from public.toernooien t
  join public.profielen p on p.id = t.eigenaar_id and p.geblokkeerd_op is null
  left join public.toernooi_stand s on s.toernooi_id = t.id
  where length(p_code) = 64 and t.schermcode = p_code
$$;

/* Bericht naar de kijkers en het publieksscherm van een toernooi. Een fout mag nooit iets tegenhouden. */
create function public._live_seintje(p_toernooi uuid, p_event text, p_bericht jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien;
begin
  select * into t from public.toernooien where id = p_toernooi;
  if t.id is null then return; end if;
  if t.live_openbaar and t.livecode is not null then
    perform realtime.send(p_bericht, p_event, 'live:' || t.livecode, false);
  end if;
  perform realtime.send(p_bericht, p_event, 'scherm:' || t.schermcode, false);
exception when others then
  null;
end $$;
revoke execute on function public._live_seintje(uuid, text, jsonb) from public, anon, authenticated;

/* De web-app stuurt de (gebundelde) stand van een bord. Alleen voor de server (service-rol). */
create function public.live_sturen(p_toernooi uuid, p_bericht jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if octet_length(p_bericht::text) > 4000 then raise exception 'Bericht te groot'; end if;
  perform public._live_seintje(p_toernooi, 'bord', p_bericht);
end $$;
revoke execute on function public.live_sturen(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.live_sturen(uuid, jsonb) to service_role;

/* Triggers: stand gewijzigd → kijkers halen opnieuw op (het publieksscherm kreeg dit seintje al). */
create function public._live_stand_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.toernooien;
begin
  select * into t from public.toernooien where id = new.toernooi_id;
  if t.live_openbaar and t.livecode is not null then
    begin
      perform realtime.send(jsonb_build_object('soort', 'stand'), 'wijziging', 'live:' || t.livecode, false);
    exception when others then null;
    end;
  end if;
  return null;
end $$;
create trigger live_stand after insert or update on public.toernooi_stand
  for each row execute function public._live_stand_gewijzigd();

/* Wedstrijd op een bord gezet, begonnen, uitgespeeld, bevestigd of vervallen → kijkers en scherm halen opnieuw op. */
create function public._live_wedstrijd_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._live_seintje(new.toernooi_id, 'wijziging', jsonb_build_object('soort', 'borden', 'bord', new.bord));
  return null;
end $$;
create trigger live_wedstrijd_nieuw after insert on public.wedstrijden
  for each row execute function public._live_wedstrijd_gewijzigd();
create trigger live_wedstrijd_status after update of status, bord on public.wedstrijden
  for each row when (old.status is distinct from new.status or old.bord is distinct from new.bord)
  execute function public._live_wedstrijd_gewijzigd();

/* Live uit of nieuwe code: open livepagina's merken dat meteen. */
create function public._live_toernooi_gewijzigd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.livecode is not null and (not new.live_openbaar or new.livecode is distinct from old.livecode) then
    begin
      perform realtime.send(jsonb_build_object('soort', 'code'), 'wijziging', 'live:' || old.livecode, false);
    exception when others then null;
    end;
  end if;
  -- publieksscherm: QR-code van de livepagina tonen of weghalen
  perform public._scherm_seintje(new.id, 'toernooi');
  return null;
end $$;
create trigger live_toernooi after update of live_openbaar, livecode on public.toernooien
  for each row execute function public._live_toernooi_gewijzigd();

revoke execute on function public._live_stand_gewijzigd() from public, anon, authenticated;
revoke execute on function public._live_wedstrijd_gewijzigd() from public, anon, authenticated;
revoke execute on function public._live_toernooi_gewijzigd() from public, anon, authenticated;
