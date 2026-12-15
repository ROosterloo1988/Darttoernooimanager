import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverUrl } from "./url";

/** Client met service-rol: alleen op de server, alleen voor beheerdersacties (blokkeren). */
export function maakAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(serverUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
