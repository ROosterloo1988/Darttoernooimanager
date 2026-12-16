import "server-only";
/*
 * Live meekijken (v2 fase 8): de stand van een bord naar de kijkers en het publieksscherm sturen.
 * Gebundeld tot hooguit één bericht per seconde per wedstrijd (altijd het laatste), zodat ook 16 borden
 * met honderden kijkers weinig verkeer geven. De database stuurt het bericht via realtime (live_sturen).
 */
import { bundel, type LiveBord } from "@dart/logica/live";
import { maakAdminClient } from "@/lib/supabase/admin";

const sturen = bundel<{ toernooi: string; bericht: LiveBord }>(1000, (_, { toernooi, bericht }) => {
  const sb = maakAdminClient();
  if (!sb) return;
  void sb.rpc("live_sturen", { p_toernooi: toernooi, p_bericht: bericht }).then(({ error }) => {
    if (error) console.error("live sturen:", error.message);
  });
});

/** Stand van een bord melden (gebundeld per wedstrijd). */
export function liveMelden(toernooi: string, bericht: LiveBord) {
  sturen(bericht.id, { toernooi, bericht });
}
