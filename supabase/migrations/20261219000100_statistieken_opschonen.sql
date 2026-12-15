-- Statistieken van spelers kloppend houden
--
-- 1. Afronden ongedaan maken (status 'afgerond' -> iets anders) wist de vastgelegde eindresultaten van dat
--    toernooi; bij opnieuw afronden worden ze opnieuw vastgelegd. Zo telt een heropend toernooi niet meer mee
--    bij "deelnames" en "gewonnen".
-- 2. Een inschrijving verwijderen wist ook het resultaat van die speler in dat toernooi. Een speler (persoon)
--    die nergens meer ingeschreven staat en geen resultaten meer heeft, wordt verwijderd.
--    Dat gebeurt vanzelf bij het verwijderen van een inschrijving of van een heel toernooi.
-- 3. Eenmalig: bestaande resultaten van niet-afgeronde toernooien en losse spelers opruimen.

create function public._resultaten_bij_heropenen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'afgerond' and new.status <> 'afgerond' then
    delete from public.toernooi_resultaten where toernooi_id = new.id;
  end if;
  return null;
end $$;
create trigger resultaten_bij_heropenen after update of status on public.toernooien
  for each row execute function public._resultaten_bij_heropenen();

create function public._losse_speler_opruimen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- zonder inschrijving geen resultaat in dat toernooi
  if tg_table_name = 'inschrijvingen' then
    delete from public.toernooi_resultaten where toernooi_id = old.toernooi_id and persoon_id = old.persoon_id;
  end if;
  delete from public.personen p
  where p.id = old.persoon_id
    and not exists (select 1 from public.inschrijvingen i where i.persoon_id = p.id)
    and not exists (select 1 from public.toernooi_resultaten r where r.persoon_id = p.id);
  return null;
end $$;
create trigger losse_speler_na_inschrijving after delete on public.inschrijvingen
  for each row execute function public._losse_speler_opruimen();
create trigger losse_speler_na_resultaat after delete on public.toernooi_resultaten
  for each row execute function public._losse_speler_opruimen();

revoke execute on function public._resultaten_bij_heropenen(), public._losse_speler_opruimen() from public, anon, authenticated;

-- eenmalig opruimen
delete from public.toernooi_resultaten r
  using public.toernooien t where t.id = r.toernooi_id and t.status <> 'afgerond';
delete from public.personen p
  where not exists (select 1 from public.inschrijvingen i where i.persoon_id = p.id)
    and not exists (select 1 from public.toernooi_resultaten r where r.persoon_id = p.id);
