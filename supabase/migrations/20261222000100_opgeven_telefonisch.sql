-- Opgeven via de telefoon (optioneel): naam en mobiel nummer van de contactpersoon, voor op de poster.
-- Het nummer wordt opgeslagen als 10 cijfers, beginnend met 06.
alter table public.toernooien
  add column opgeven_naam text constraint toernooien_opgeven_naam_lengte check (char_length(opgeven_naam) <= 60),
  add column opgeven_telefoon text constraint toernooien_opgeven_telefoon_vorm check (opgeven_telefoon ~ '^06[0-9]{8}$');
