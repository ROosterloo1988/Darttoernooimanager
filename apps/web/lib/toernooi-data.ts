import "server-only";
import { cache } from "react";
import { maakServerClient } from "@/lib/supabase/server";
import type { Toernooi } from "@/lib/toernooi";

/** Toernooi ophalen (één keer per request, gedeeld door layout en pagina). RLS bepaalt of je het mag zien. */
export const haalToernooi = cache(async (id: string): Promise<Toernooi | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await maakServerClient();
  const { data } = await supabase.from("toernooien").select("*").eq("id", id).maybeSingle<Toernooi>();
  return data;
});
