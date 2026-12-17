-- v2: doorgang per poulegrootte en de winnaarsronde aanvullen.
-- toernooien.doorgang.per_grootte (optioneel, bijv. {"5":3}) en doorgang.aanvullen (optioneel, true) gaan bij het
-- sluiten van de inschrijving mee in de stand als settings.doorPerGrootte en settings.aanvullen.
-- Zonder die velden is de stand precies als voorheen. Alleen toernooi_starten verandert; de rest van de functie is
-- gelijk aan 20261229000100_v2_best_of_per_ronde.sql.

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
      'slipStats', true)
      || case when jsonb_typeof(t.speelformat -> 'ronden') = 'object' and t.speelformat -> 'ronden' <> '{}'::jsonb
              then jsonb_build_object('bestOfRonden', t.speelformat -> 'ronden') else '{}'::jsonb end
      || case when jsonb_typeof(t.doorgang -> 'per_grootte') = 'object' and t.doorgang -> 'per_grootte' <> '{}'::jsonb
              then jsonb_build_object('doorPerGrootte', t.doorgang -> 'per_grootte') else '{}'::jsonb end
      || case when coalesce((t.doorgang ->> 'aanvullen')::boolean, false)
              then jsonb_build_object('aanvullen', true) else '{}'::jsonb end,
    'plan', null, 'pools', '[]'::jsonb, 'ko', null);
  perform public._stap_vastleggen(p_toernooi, 'Inschrijving gesloten (' || n || ' aanwezig)', s.stand);
  update public.toernooi_stand set stand = nieuw, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = p_toernooi;
  update public.toernooien set status = 'bezig' where id = p_toernooi and status in ('concept', 'inschrijving');
  return jsonb_build_object('ok', true, 'versie', s.versie + 1, 'stand', nieuw);
end $$;
