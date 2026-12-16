-- v2: een knock-outwedstrijd die op een bord al loopt, blijft staan als de wedstrijdtafel een eerdere uitslag
-- ongedaan maakt (zie koLopendTerugzetten in packages/dartlogica/src/bord.ts). De route handler past de stand aan;
-- deze functie slaat hem op, met versiecontrole. Geen stap in het logboek: "ongedaan" en "opnieuw" aan de tafel
-- blijven zo precies werken zoals ze werkten.

create function public.bord_api_ko_terugzetten(p_token_hash text, p_wedstrijd uuid, p_versie int, p_stand jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.bord_apparaten; w public.wedstrijden; s public.toernooi_stand;
begin
  a := public._bord_apparaat(p_token_hash);
  select * into w from public.wedstrijden where id = p_wedstrijd;
  if w.id is null or w.toernooi_id <> a.toernooi_id or w.bord is distinct from a.bord then
    raise exception 'Deze wedstrijd hoort niet bij dit bord.' using errcode = '42501';
  end if;
  if w.status not in ('bezig', 'uitgespeeld') or w.sleutel like 'P:%' then
    return jsonb_build_object('ok', false, 'reden', 'status');
  end if;
  if not public._stand_geldig(p_stand) then raise exception 'Ongeldige toernooistand'; end if;
  if p_stand ->> 'phase' <> 'knockout' or not exists (
       select 1 from jsonb_array_elements(coalesce(p_stand #> '{ko,boards}', '[]'::jsonb)) b
       where (b ->> 'n')::int = a.bord and b ->> 'matchId' = w.sleutel) then
    raise exception 'De wedstrijd staat in deze stand niet op dit bord.';
  end if;
  s := public._stand_vergrendelen(w.toernooi_id);
  if s.versie <> p_versie then return jsonb_build_object('ok', false, 'reden', 'versie', 'versie', s.versie); end if;
  update public.toernooi_stand set stand = p_stand, versie = s.versie + 1, bijgewerkt_op = now() where toernooi_id = w.toernooi_id;
  return jsonb_build_object('ok', true, 'versie', s.versie + 1);
end $$;

revoke execute on function public.bord_api_ko_terugzetten(text, uuid, int, jsonb) from public, anon, authenticated;
grant execute on function public.bord_api_ko_terugzetten(text, uuid, int, jsonb) to service_role;
