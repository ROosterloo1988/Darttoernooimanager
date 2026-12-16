-- Opmerking op de poster (optioneel), bijv. voorwaarden: "Alleen voor leden", "Minimumleeftijd 16 jaar".
alter table public.toernooien
  add column poster_opmerking text constraint toernooien_poster_opmerking_lengte check (char_length(poster_opmerking) <= 200);
