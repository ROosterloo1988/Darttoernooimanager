-- Fase 6: offline werken en JSON-uitwisseling met de offline app.
--
-- Bij het importeren van een back-up van de offline app hebben de spelers id's als "p1", "p2".
-- Online is elke speler een persoon van de organisator. Deze functie zoekt de personen op naam op
-- (of maakt ze aan), zorgt dat ze ingeschreven en aanwezig zijn en geeft hun id's terug in dezelfde
-- volgorde. De app vervangt daarna de id's in de stand en slaat die op met stand_opslaan (zodat de
-- import, zoals elke stap, ongedaan gemaakt kan worden).

create function public.spelers_koppelen(p_toernooi uuid, p_namen text[], p_bezig boolean)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare t public.toernooien; v_naam text; v_persoon uuid; uit uuid[] := '{}'; n int;
begin
  if not public.is_eigenaar(p_toernooi) then raise exception 'Alleen de organisator kan een back-up importeren'; end if;
  n := coalesce(array_length(p_namen, 1), 0);
  if n = 0 then raise exception 'De back-up bevat geen spelers'; end if;
  if n > 1000 then raise exception 'Te veel spelers in de back-up'; end if;
  if (select count(distinct lower(regexp_replace(trim(x), '\s+', ' ', 'g'))) from unnest(p_namen) x) <> n then
    raise exception 'De back-up bevat spelers met dezelfde naam. Pas de namen eerst aan in de offline app.';
  end if;
  select * into t from public.toernooien where id = p_toernooi for update;
  if t.status = 'afgerond' then raise exception 'Dit toernooi is al afgerond'; end if;
  foreach v_naam in array p_namen loop
    v_persoon := public._persoon_voor_naam(t.eigenaar_id, v_naam);
    insert into public.inschrijvingen (toernooi_id, persoon_id, status, aanwezig_op, bron)
      values (p_toernooi, v_persoon, 'aangemeld', now(), 'import')
      on conflict (toernooi_id, persoon_id) do update
        set status = 'aangemeld', wachtlijst_positie = null,
            aanwezig_op = coalesce(public.inschrijvingen.aanwezig_op, now());
    uit := uit || v_persoon;
  end loop;
  perform public._wachtlijst_doorschuiven(p_toernooi);   -- wachtlijst hernummeren
  if p_bezig then
    update public.toernooien set status = 'bezig' where id = p_toernooi and status in ('concept', 'inschrijving');
  end if;
  return uit;
end $$;

revoke execute on function public.spelers_koppelen(uuid, text[], boolean) from public, anon;
grant execute on function public.spelers_koppelen(uuid, text[], boolean) to authenticated;
