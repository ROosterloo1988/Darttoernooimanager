-- Versie 2, fase 4: X01 scoren op de tablet.
-- - toernooien.formats: per fase (poule/ko/finale) startscore, in, uit en sets. Leeg = gedrag van 0.99
--   (startscore uit speelformat, double out, geen sets). "Best of" (legs) blijft in de stand.
-- - wedstrijden.begint: wie de eerste leg begint (bull-up of keuze).
-- - wedstrijd_legs en beurten: elke beurt met een id van de tablet (idempotent). De server rekent alles na met
--   dezelfde X01-logica (@dart/logica/x01) en legt de afgeleide waarden vast (rest, bust, uitgegooid, legs).
-- - Bevestigen: de uitslag gaat als stap in de toernooistand (koSetWinner, met versiecontrole). Daarna zet de
--   knock-outlogica de volgende wedstrijd op het bord, die vanzelf naar de tablet gaat.
-- Alles is nieuw of heeft een default; handmatige toernooien merken er niets van.

alter table public.toernooien add column formats jsonb not null default '{}'
  check (jsonb_typeof(formats) = 'object');

alter table public.wedstrijden add column begint text;
alter table public.wedstrijden add constraint wedstrijden_begint_check
  check (begint is null or begint in (deelnemer_a, deelnemer_b));

create table public.wedstrijd_legs (
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  set_nr smallint not null default 1,
  leg_nr smallint not null,
  begint text not null,
  startspelers jsonb not null default '{}',   -- koppels: {deelnemer: persoon_id} wie van het koppel begint
  winnaar text,
  darts smallint,                             -- darts van de winnaar (bij koppels: beide spelers samen)
  primary key (wedstrijd_id, set_nr, leg_nr)
);

create table public.beurten (
  id uuid primary key,                        -- door de tablet gemaakt: opnieuw versturen is veilig
  wedstrijd_id uuid not null references public.wedstrijden (id) on delete cascade,
  set_nr smallint not null default 1,
  leg_nr smallint not null,
  volgnr smallint not null,
  deelnemer text not null,
  persoon_id uuid not null references public.personen (id) on delete cascade,
  score smallint not null check (score between 0 and 180),
  rest_voor smallint not null,
  bust boolean not null default false,
  uitgegooid boolean not null default false,
  darts smallint not null default 3 check (darts between 1 and 3),
  darts_op_dubbel smallint check (darts_op_dubbel between 0 and 3),
  ongedaan boolean not null default false,
  revisie smallint not null default 1,
  apparaat_id uuid references public.bord_apparaten (id) on delete set null,
  ingevoerd_op timestamptz not null default now(),
  ontvangen_op timestamptz not null default now()
);
create unique index beurten_plek on public.beurten (wedstrijd_id, set_nr, leg_nr, volgnr) where not ongedaan;
create index beurten_wedstrijd_idx on public.beurten (wedstrijd_id);
create index beurten_persoon_idx on public.beurten (persoon_id);

alter table public.wedstrijd_legs enable row level security;
alter table public.beurten enable row level security;
create policy "legs lezen" on public.wedstrijd_legs for select to authenticated
  using (exists (select 1 from public.wedstrijden w where w.id = wedstrijd_id and public.mag_bedienen(w.toernooi_id)));
create policy "beurten lezen" on public.beurten for select to authenticated
  using (exists (select 1 from public.wedstrijden w where w.id = wedstrijd_id and public.mag_bedienen(w.toernooi_id)));

-- ============ HULPFUNCTIES ============
/* Een wedstrijd zoals de tablet die krijgt: de rij, met de legs en alle beurten (ook ongedaan gemaakte). */
create function public._wedstrijd_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(w) - 'gecorrigeerd_door') || jsonb_build_object(
    'legs', coalesce((select jsonb_agg(jsonb_build_object('set', l.set_nr, 'leg', l.leg_nr, 'startspelers', l.startspelers)
                                       order by l.set_nr, l.leg_nr)
                      from public.wedstrijd_legs l where l.wedstrijd_id = w.id), '[]'::jsonb),
    'beurten', coalesce((select jsonb_agg(jsonb_build_object(
                           'id', b.id, 'set', b.set_nr, 'leg', b.leg_nr, 'nr', b.volgnr, 'deelnemer', b.deelnemer,
                           'persoon', b.persoon_id, 'score', b.score, 'darts', b.darts, 'dubbel', b.darts_op_dubbel,
                           'ongedaan', b.ongedaan) order by b.set_nr, b.leg_nr, b.volgnr, b.ontvangen_op)
                         from public.beurten b where b.wedstrijd_id = w.id), '[]'::jsonb))
  from public.wedstrijden w where w.id = p_id;
$$;
revoke execute on function public._wedstrijd_json(uuid) from public, anon, authenticated;

/* Apparaat bij een token (anders 28000). */
create function public._bord_apparaat(p_token_hash text) returns public.bord_apparaten
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten;
begin
  select * into a from public.bord_apparaten where token_hash = p_token_hash and ontkoppeld_op is null;
  if a.id is null then raise exception 'Deze tablet is niet (meer) gekoppeld.' using errcode = '28000'; end if;
  return a;
end $$;
revoke execute on function public._bord_apparaat(text) from public, anon, authenticated;

/* De wedstrijd, vergrendeld, als die op het bord van dit apparaat staat (anders 42501). */
create function public._bord_wedstrijd(p_apparaat public.bord_apparaten, p_wedstrijd uuid) returns public.wedstrijden
language plpgsql security definer set search_path = '' as $$
declare w public.wedstrijden;
begin
  select * into w from public.wedstrijden where id = p_wedstrijd for update;
  if w.id is null or w.toernooi_id <> p_apparaat.toernooi_id or w.bord is distinct from p_apparaat.bord then
    raise exception 'Deze wedstrijd hoort niet bij dit bord.' using errcode = '42501';
  end if;
  return w;
end $$;
revoke execute on function public._bord_wedstrijd(public.bord_apparaten, uuid) from public, anon, authenticated;

/* Beurten uit de jsonb-lijst van de tablet als rijen. */
create function public._beurten_lijst(p jsonb) returns table (
  id uuid, set_nr smallint, leg_nr smallint, volgnr smallint, deelnemer text, persoon_id uuid, score smallint,
  rest_voor smallint, bust boolean, uitgegooid boolean, darts smallint, darts_op_dubbel smallint, ongedaan boolean,
  ingevoerd_op timestamptz)
language sql immutable set search_path = '' as $$
  select x.id, x.set_nr, x.leg_nr, x.volgnr, x.deelnemer, x.persoon_id, x.score, x.rest_voor, x.bust, x.uitgegooid,
         x.darts, x.darts_op_dubbel, coalesce(x.ongedaan, false), x.ingevoerd_op
  from jsonb_to_recordset(coalesce(p, '[]'::jsonb)) as x(
    id uuid, set_nr smallint, leg_nr smallint, volgnr smallint, deelnemer text, persoon_id uuid, score smallint,
    rest_voor smallint, bust boolean, uitgegooid boolean, darts smallint, darts_op_dubbel smallint, ongedaan boolean,
    ingevoerd_op timestamptz);
$$;
revoke execute on function public._beurten_lijst(jsonb) from public, anon, authenticated;

-- ============ TABLET-API (vervangt de versies van fase 3) ============
create or replace function public.bord_api_ophalen(p_token_hash text, p_status jsonb default null) returns jsonb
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
                                   'speelformat', t.speelformat, 'formats', t.formats, 'datum', t.datum),
    'bord_modus', case when a.bord is null then null else public._bord_modus(t.id, a.bord) end,
    'stand', v_stand,
    'versie', v_versie,
    -- namen van alle spelers van koppels (ook vervangen spelers: zij kunnen al beurten hebben)
    'personen', coalesce((
      select jsonb_object_agg(l.persoon_id, p.naam)
      from public.inschrijving_leden l join public.personen p on p.id = l.persoon_id
      where l.toernooi_id = t.id), '{}'::jsonb)
  );
end $$;

/* Klaarzetten (zie fase 3), nu ook voor wedstrijden die al bezig zijn:
   - een bezige wedstrijd die (via de wedstrijdtafel) naar dit bord is verplaatst, gaat hier verder;
   - een bezige of uitgespeelde wedstrijd die niet meer op dit bord staat, vervalt (de tafel heeft hem afgehandeld);
   - een bevestigde wedstrijd die weer op het bord staat (de tafel heeft de uitslag ongedaan gemaakt), wordt
     weer "uitgespeeld": de tablet toont de samenvatting en kan opnieuw bevestigen of verder corrigeren. */
create or replace function public.bord_api_klaarzetten(p_token_hash text, p_sleutel text, p_a text, p_b text, p_format jsonb, p_teller text)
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
  -- wat niet meer op dit bord staat, vervalt (ook als het al bezig was)
  update public.wedstrijden set status = 'geannuleerd', versie = versie + 1
  where toernooi_id = a.toernooi_id and bord = a.bord and status in ('klaar', 'bezig', 'uitgespeeld')
    and sleutel is distinct from p_sleutel;
  if p_sleutel is null then return null; end if;

  select * into w from public.wedstrijden
  where toernooi_id = a.toernooi_id and sleutel = p_sleutel and status <> 'geannuleerd' for update;
  if w.id is not null and (w.deelnemer_a <> p_a or w.deelnemer_b <> p_b) then
    -- andere spelers (de tafel heeft een eerdere uitslag gewijzigd): opnieuw klaarzetten
    update public.wedstrijden set status = 'geannuleerd', versie = versie + 1 where id = w.id;
    w := null;
  elsif w.id is not null and w.bord is distinct from a.bord then
    if w.status = 'klaar' then
      update public.wedstrijden set status = 'geannuleerd', versie = versie + 1 where id = w.id;
      w := null;
    else
      -- verplaatst terwijl hij bezig was: hier verder spelen
      update public.wedstrijden set bord = a.bord, apparaat_id = a.id, versie = versie + 1 where id = w.id returning * into w;
    end if;
  end if;
  if w.id is not null and w.status = 'bevestigd' then
    update public.wedstrijden set status = 'uitgespeeld', bevestigd_op = null, versie = versie + 1 where id = w.id returning * into w;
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
    -- teller of format aangepast; zolang er nog niet gegooid is, volgt de wedstrijd dat
    update public.wedstrijden
    set teller_deelnemer = p_teller, format = p_format, versie = versie + 1,
        teller_persoon = case when teller_deelnemer is distinct from p_teller then null else teller_persoon end
    where id = w.id returning * into w;
  elsif w.status in ('bezig', 'uitgespeeld') and w.teller_deelnemer is distinct from p_teller then
    -- alleen de teller mag nog wijzigen (het format ligt vast zodra er gegooid is). Geen nieuwe versie:
    -- de teller botst niet met de beurten die de tablet intussen invoert
    update public.wedstrijden set teller_deelnemer = p_teller, teller_persoon = null
    where id = w.id returning * into w;
  end if;
  return public._wedstrijd_json(w.id);
end $$;

create or replace function public.bord_api_teller(p_token_hash text, p_wedstrijd uuid, p_persoon uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden;
begin
  a := public._bord_apparaat(p_token_hash);
  w := public._bord_wedstrijd(a, p_wedstrijd);
  if w.status not in ('klaar', 'bezig') then raise exception 'Deze wedstrijd is al afgelopen.'; end if;
  if p_persoon is not null and not exists (
       select 1 from public.inschrijving_leden l
       where l.inschrijving_id::text = w.teller_deelnemer and l.persoon_id = p_persoon and l.actief_tot is null) then
    raise exception 'Deze speler hoort niet bij het tellende koppel.';
  end if;
  -- geen nieuwe versie: de tellerkeuze botst niet met beurten die nog onderweg zijn
  update public.wedstrijden set teller_persoon = p_persoon where id = w.id;
  return public._wedstrijd_json(w.id);
end $$;

/* Beurten van de tablet opslaan: de hele lijst van de wedstrijd (ook ongedaan gemaakte beurten), met de
   waarden die de route handler met @dart/logica/x01 heeft nagerekend. Opnieuw versturen is veilig.
   p_versie = de versie van de wedstrijd die de tablet kent: is die veranderd (de wedstrijdtafel paste iets aan),
   dan wordt niets opgeslagen en krijgt de tablet de stand van de server terug. Er wordt nooit stil overschreven. */
create function public.bord_api_beurten(
  p_token_hash text, p_wedstrijd uuid, p_versie int, p_begint text, p_legs jsonb, p_beurten jsonb, p_uitkomst jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden; v_status text := coalesce(p_uitkomst ->> 'status', 'bezig');
begin
  a := public._bord_apparaat(p_token_hash);
  w := public._bord_wedstrijd(a, p_wedstrijd);
  if w.status not in ('klaar', 'bezig', 'uitgespeeld') then
    return jsonb_build_object('ok', false, 'reden', case when w.status = 'bevestigd' then 'bevestigd' else 'vervallen' end,
                              'wedstrijd', public._wedstrijd_json(w.id));
  end if;
  if w.versie <> p_versie then
    return jsonb_build_object('ok', false, 'reden', 'versie', 'wedstrijd', public._wedstrijd_json(w.id));
  end if;
  if v_status not in ('klaar', 'bezig', 'uitgespeeld') then raise exception 'Ongeldige status'; end if;

  if exists (select 1 from public._beurten_lijst(p_beurten) b where b.deelnemer not in (w.deelnemer_a, w.deelnemer_b)) then
    raise exception 'Beurt van een speler die niet in deze wedstrijd speelt.';
  end if;

  -- 1. ongedaan gemaakt (of niet meer in de lijst)
  update public.beurten t set ongedaan = true, revisie = t.revisie + 1
  where t.wedstrijd_id = w.id and not t.ongedaan
    and not exists (select 1 from public._beurten_lijst(p_beurten) b where b.id = t.id and not b.ongedaan);
  -- 2. gewijzigd (correctie achteraf)
  update public.beurten t
  set set_nr = b.set_nr, leg_nr = b.leg_nr, volgnr = b.volgnr, deelnemer = b.deelnemer, persoon_id = b.persoon_id,
      score = b.score, rest_voor = b.rest_voor, bust = b.bust, uitgegooid = b.uitgegooid, darts = b.darts,
      darts_op_dubbel = b.darts_op_dubbel, ongedaan = false, revisie = t.revisie + 1
  from public._beurten_lijst(p_beurten) b
  where t.id = b.id and t.wedstrijd_id = w.id and not b.ongedaan
    and (t.set_nr, t.leg_nr, t.volgnr, t.deelnemer, t.persoon_id, t.score, t.rest_voor, t.bust, t.uitgegooid, t.darts, t.darts_op_dubbel, t.ongedaan)
        is distinct from (b.set_nr, b.leg_nr, b.volgnr, b.deelnemer, b.persoon_id, b.score, b.rest_voor, b.bust, b.uitgegooid, b.darts, b.darts_op_dubbel, false);
  -- 3. nieuw
  insert into public.beurten (id, wedstrijd_id, set_nr, leg_nr, volgnr, deelnemer, persoon_id, score, rest_voor, bust,
                              uitgegooid, darts, darts_op_dubbel, ongedaan, apparaat_id, ingevoerd_op)
  select b.id, w.id, b.set_nr, b.leg_nr, b.volgnr, b.deelnemer, b.persoon_id, b.score, b.rest_voor, b.bust,
         b.uitgegooid, b.darts, b.darts_op_dubbel, b.ongedaan, a.id, coalesce(b.ingevoerd_op, now())
  from public._beurten_lijst(p_beurten) b
  where not exists (select 1 from public.beurten t where t.id = b.id)
  order by b.ongedaan desc, b.set_nr, b.leg_nr, b.volgnr
  on conflict (id) do nothing;
  -- wie er echt gespeeld heeft (ook een invaller)
  insert into public.wedstrijd_spelers (wedstrijd_id, deelnemer, persoon_id)
  select distinct w.id, b.deelnemer, b.persoon_id from public._beurten_lijst(p_beurten) b where not b.ongedaan
  on conflict do nothing;

  -- legs (afgeleid)
  delete from public.wedstrijd_legs where wedstrijd_id = w.id;
  insert into public.wedstrijd_legs (wedstrijd_id, set_nr, leg_nr, begint, startspelers, winnaar, darts)
  select w.id, l.set_nr, l.leg_nr, l.begint, coalesce(l.startspelers, '{}'::jsonb), l.winnaar, l.darts
  from jsonb_to_recordset(coalesce(p_legs, '[]'::jsonb)) as l(set_nr smallint, leg_nr smallint, begint text, startspelers jsonb, winnaar text, darts smallint);

  -- uitkomst; alleen bijwerken als er iets verandert (anders geen onnodige seintjes)
  update public.wedstrijden
  set status = v_status, begint = p_begint,
      winnaar = case when v_status = 'uitgespeeld' then p_uitkomst ->> 'winnaar' end,
      legs_a = coalesce((p_uitkomst ->> 'legs_a')::smallint, 0), legs_b = coalesce((p_uitkomst ->> 'legs_b')::smallint, 0),
      sets_a = coalesce((p_uitkomst ->> 'sets_a')::smallint, 0), sets_b = coalesce((p_uitkomst ->> 'sets_b')::smallint, 0),
      gestart_op = case when v_status <> 'klaar' then coalesce(gestart_op, now()) end,
      uitgespeeld_op = case when v_status = 'uitgespeeld' then coalesce(uitgespeeld_op, now()) end,
      apparaat_id = a.id
  where id = w.id
    and (status, begint, winnaar, legs_a, legs_b, sets_a, sets_b) is distinct from
        (v_status, p_begint, case when v_status = 'uitgespeeld' then p_uitkomst ->> 'winnaar' end,
         coalesce((p_uitkomst ->> 'legs_a')::smallint, 0), coalesce((p_uitkomst ->> 'legs_b')::smallint, 0),
         coalesce((p_uitkomst ->> 'sets_a')::smallint, 0), coalesce((p_uitkomst ->> 'sets_b')::smallint, 0));
  return jsonb_build_object('ok', true, 'wedstrijd', public._wedstrijd_json(w.id));
end $$;

/* Voor bevestigen: de uitgespeelde wedstrijd en de huidige toernooistand. */
create function public.bord_api_bevestig_info(p_token_hash text, p_wedstrijd uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden; s public.toernooi_stand;
begin
  a := public._bord_apparaat(p_token_hash);
  w := public._bord_wedstrijd(a, p_wedstrijd);
  select * into s from public.toernooi_stand where toernooi_id = w.toernooi_id;
  return jsonb_build_object('wedstrijd', public._wedstrijd_json(w.id), 'stand', s.stand, 'versie', s.versie, 'bord', a.bord);
end $$;

/* De uitslag in de toernooistand zetten (de route handler deed koSetWinner) en de wedstrijd bevestigen.
   Met versiecontrole zoals stand_opslaan; de stap komt in het logboek (ongedaan te maken aan de tafel). */
create function public.bord_api_uitslag(p_token_hash text, p_wedstrijd uuid, p_versie int, p_stand jsonb, p_label text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden; s public.toernooi_stand;
begin
  a := public._bord_apparaat(p_token_hash);
  w := public._bord_wedstrijd(a, p_wedstrijd);
  if w.status = 'bevestigd' then return jsonb_build_object('ok', true, 'al', true); end if;
  if w.status <> 'uitgespeeld' then raise exception 'Deze wedstrijd is nog niet uitgespeeld.'; end if;
  if not public._stand_geldig(p_stand) then raise exception 'Ongeldige toernooistand'; end if;
  s := public._stand_vergrendelen(w.toernooi_id);
  if s.versie <> p_versie then return jsonb_build_object('ok', false, 'versie', s.versie); end if;
  perform public._stap_vastleggen(w.toernooi_id, p_label, s.stand);
  update public.toernooi_stand set stand = p_stand, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = w.toernooi_id;
  update public.wedstrijden set status = 'bevestigd', bevestigd_op = now() where id = w.id;
  return jsonb_build_object('ok', true, 'versie', s.versie + 1);
end $$;

revoke execute on function public.bord_api_beurten(text, uuid, int, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.bord_api_bevestig_info(text, uuid) from public, anon, authenticated;
revoke execute on function public.bord_api_uitslag(text, uuid, int, jsonb, text) from public, anon, authenticated;
grant execute on function public.bord_api_beurten(text, uuid, int, text, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.bord_api_bevestig_info(text, uuid) to service_role;
grant execute on function public.bord_api_uitslag(text, uuid, int, jsonb, text) to service_role;

-- tablets ook seinen als de formats per fase wijzigen
drop trigger if exists bord_toernooi on public.toernooien;
create trigger bord_toernooi after update of naam, status, modus, borden, speelformat, formats on public.toernooien
  for each row execute function public._bord_toernooi_gewijzigd();
