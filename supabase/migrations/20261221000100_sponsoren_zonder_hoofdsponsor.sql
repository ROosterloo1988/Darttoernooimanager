-- Herstel: sponsoren kiezen zonder hoofdsponsor mislukte ("null value in column hoofdsponsor"), omdat
-- p_sponsoren[k] = null geen false maar null oplevert.
create or replace function public.toernooi_sponsoren_zetten(p_toernooi uuid, p_sponsoren uuid[], p_hoofdsponsor uuid)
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
      values (p_toernooi, p_sponsoren[k], coalesce(p_sponsoren[k] = p_hoofdsponsor, false), k)
      on conflict do nothing;
  end loop;
  perform public._scherm_seintje(p_toernooi, 'sponsoren');
end $$;
