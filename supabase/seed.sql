-- Demo-gegevens voor lokale ontwikkeling (niet voor productie).
-- Alle accounts hebben wachtwoord: darts123
--   beheerder@demo.nl    platformbeheerder
--   organisator@demo.nl  Dartclub De Pijl (met toernooien en historie)
--   bullseye@demo.nl     tweede organisator (om af te schermen te testen)
--   medewerker@demo.nl   medewerker bij het lopende toernooi van De Pijl

do $$
declare
  u record;
begin
  for u in select * from (values
    ('00000000-0000-4000-a000-000000000001'::uuid, 'beheerder@demo.nl', 'Platformbeheer', ''),
    ('00000000-0000-4000-a000-000000000002'::uuid, 'organisator@demo.nl', 'Jan de Vries', 'Dartclub De Pijl'),
    ('00000000-0000-4000-a000-000000000003'::uuid, 'bullseye@demo.nl', 'Sanne Bakker', 'Café Bullseye'),
    ('00000000-0000-4000-a000-000000000004'::uuid, 'medewerker@demo.nl', 'Piet Medewerker', '')
  ) as t(id, email, naam, org) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('darts123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('naam', u.naam, 'organisatie_naam', u.org),
      now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now());
  end loop;
end $$;

update public.profielen set rol = 'beheerder' where email = 'beheerder@demo.nl';

-- Toernooien van De Pijl
insert into public.toernooien (id, eigenaar_id, naam, datum, starttijd, locatie, borden, max_deelnemers, inschrijfgeld_centen, status) values
  ('10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000002', 'Voorjaarstoernooi', current_date - 120, '19:30', 'Clubhuis De Pijl', 2, 32, 500, 'afgerond'),
  ('10000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002', 'Zomeravondtoernooi', current_date - 40, '19:30', 'Clubhuis De Pijl', 2, 32, 500, 'afgerond'),
  ('10000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000002', 'Clubkampioenschap', current_date, '13:00', 'Sporthal De Brug', 6, 64, 750, 'bezig'),
  ('10000000-0000-4000-a000-000000000004', '00000000-0000-4000-a000-000000000002', 'Kersttoernooi', current_date + 12, '19:00', 'Clubhuis De Pijl', 4, 48, 500, 'inschrijving');
-- Toernooi van de andere organisator
insert into public.toernooien (id, eigenaar_id, naam, datum, locatie, borden, status) values
  ('20000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000003', 'Bullseye Open', current_date + 30, 'Café Bullseye', 3, 'concept');

insert into public.toernooi_medewerkers (toernooi_id, profiel_id) values
  ('10000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000004');

-- Vaste spelers van De Pijl
insert into public.personen (id, eigenaar_id, naam)
select ('30000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-4000-a000-000000000002', naam
from unnest(array['Kees Jansen','Piet de Boer','Henk Visser','Ali Yilmaz','Mark Smit','Ingrid Mulder','Ronald Bos','Sven de Groot','Bart Peters','Lotte Meijer']) with ordinality as t(naam, n);

-- Resultaten Voorjaarstoernooi: 2 poules van 4, plek 1-2 naar WR, 3-4 naar VR
insert into public.toernooi_resultaten (toernooi_id, persoon_id, poule, poule_bord, poule_plek, ronde, bereikt, eindplaats)
select '10000000-0000-4000-a000-000000000001', ('30000000-0000-4000-a000-' || lpad(p::text, 12, '0'))::uuid, poule, bord, plek, ronde, bereikt, eind
from (values
  (1,'A',1,1,'WR','Winnaar',1),   (2,'A',1,2,'WR','Halve finale',3), (3,'A',1,3,'VR','Finale',2),       (4,'A',1,4,'VR','Halve finale',3),
  (5,'B',2,1,'WR','Finale',2),    (6,'B',2,2,'WR','Halve finale',3), (7,'B',2,3,'VR','Winnaar',1),      (8,'B',2,4,'VR','Halve finale',3)
) as t(p, poule, bord, plek, ronde, bereikt, eind);

-- Resultaten Zomeravondtoernooi: 2 poules van 5
insert into public.toernooi_resultaten (toernooi_id, persoon_id, poule, poule_bord, poule_plek, ronde, bereikt, eindplaats)
select '10000000-0000-4000-a000-000000000002', ('30000000-0000-4000-a000-' || lpad(p::text, 12, '0'))::uuid, poule, bord, plek, ronde, bereikt, eind
from (values
  (5,'A',1,1,'WR','Winnaar',1),   (1,'A',1,2,'WR','Halve finale',3), (9,'A',1,3,'VR','Halve finale',3), (2,'A',1,4,'VR','Finale',2), (10,'A',1,5,null,'Poule',null),
  (3,'B',2,1,'WR','Finale',2),    (7,'B',2,2,'WR','Halve finale',3), (4,'B',2,3,'VR','Winnaar',1),      (6,'B',2,4,'VR','Halve finale',3), (8,'B',2,5,null,'Poule',null)
) as t(p, poule, bord, plek, ronde, bereikt, eind);

-- ============ Fase 2: inschrijvingen ============
-- Kersttoernooi: max 16 → vol, met 2 op de wachtlijst. Clubkampioenschap: 24 ingeschreven, deels betaald/aanwezig.
update public.toernooien set max_deelnemers = 16, inschrijving_sluit_op = (current_date + 11)::timestamptz + interval '18 hours' where id = '10000000-0000-4000-a000-000000000004';

insert into public.personen (eigenaar_id, naam)
select '00000000-0000-4000-a000-000000000002', naam from unnest(array[
  'Anouk de Wit','Bram Hendriks','Chantal Dekker','Dennis van Dijk','Erik Brouwer','Fatima El Amrani','Gert Kok','Hanneke Vos',
  'Iwan Prins','Joost van Leeuwen','Karin Huisman','Luuk Kuipers','Monique Bosman','Niels Verhoeven','Olaf Scholten','Patricia Jacobs',
  'Rik van der Meer','Sandra Hoekstra','Tim de Haan','Ursula Koster']) as naam;

-- Kersttoernooi
insert into public.inschrijvingen (toernooi_id, persoon_id, status, email, betaald_op, aangemeld_op)
select '10000000-0000-4000-a000-000000000004', p.id, 'aangemeld', lower(replace(p.naam, ' ', '.')) || '@voorbeeld.nl',
  case when n % 3 <> 0 then now() - interval '2 days' end, now() - (n || ' hours')::interval
from (select id, naam, row_number() over (order by naam) as n from public.personen where eigenaar_id = '00000000-0000-4000-a000-000000000002') p
where n <= 16;
insert into public.inschrijvingen (toernooi_id, persoon_id, status, wachtlijst_positie, email)
select '10000000-0000-4000-a000-000000000004', p.id, 'wachtlijst', n - 16, lower(replace(p.naam, ' ', '.')) || '@voorbeeld.nl'
from (select id, naam, row_number() over (order by naam) as n from public.personen where eigenaar_id = '00000000-0000-4000-a000-000000000002') p
where n between 17 and 18;

-- Clubkampioenschap (vandaag)
insert into public.inschrijvingen (toernooi_id, persoon_id, status, email, betaald_op, aanwezig_op)
select '10000000-0000-4000-a000-000000000003', p.id, 'aangemeld', lower(replace(p.naam, ' ', '.')) || '@voorbeeld.nl',
  case when n <= 18 then now() - interval '1 day' end, case when n <= 12 then now() - interval '20 minutes' end
from (select id, naam, row_number() over (order by naam desc) as n from public.personen where eigenaar_id = '00000000-0000-4000-a000-000000000002') p
where n <= 24;

insert into public.betalingen (inschrijving_id, bedrag_centen, methode, status, betaald_op)
select i.id, t.inschrijfgeld_centen, 'tikkie', 'betaald', i.betaald_op
from public.inschrijvingen i join public.toernooien t on t.id = i.toernooi_id where i.betaald_op is not null;
