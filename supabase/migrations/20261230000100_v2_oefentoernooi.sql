-- v2 fase 10: generale repetitie. Een oefentoernooi met verzonnen spelers, om met echte tablets te oefenen.
-- Alleen additief: bestaande toernooien krijgen oefen = false en merken niets.
-- Opruimen hoeft niet apart: verwijder je het oefentoernooi, dan ruimt de bestaande trigger _losse_speler_opruimen
-- de oefenspelers op (ze doen nergens anders aan mee). Tablets hangen aan het toernooi en gaan ook weg.

alter table public.toernooien add column if not exists oefen boolean not null default false;
comment on column public.toernooien.oefen is 'Oefentoernooi (generale repetitie): verzonnen spelers, telt niet mee in de historie';
