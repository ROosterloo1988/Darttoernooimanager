import { NextResponse } from "next/server";
import { GEEN_SLEUTEL, fout, tokenHash, tokenUit } from "@/lib/bord/server";
import { maakAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* POST /api/bord/teller { wedstrijd, persoon } – koppels: welke speler van het tellende koppel telt. */
export async function POST(req: Request) {
  const token = tokenUit(req);
  if (!token) return fout(401, "Deze tablet is niet gekoppeld.", { ontkoppeld: true });
  const body = (await req.json().catch(() => ({}))) as { wedstrijd?: unknown; persoon?: unknown };
  const wedstrijd = String(body.wedstrijd ?? "");
  const persoon = body.persoon == null ? null : String(body.persoon);
  if (!UUID.test(wedstrijd) || (persoon != null && !UUID.test(persoon))) return fout(400, "Ongeldig verzoek.");
  const sb = maakAdminClient();
  if (!sb) return fout(503, GEEN_SLEUTEL);
  const { data, error } = await sb.rpc("bord_api_teller", { p_token_hash: tokenHash(token), p_wedstrijd: wedstrijd, p_persoon: persoon });
  if (error) return fout(error.code === "42501" ? 403 : 400, error.message);
  return NextResponse.json({ wedstrijd: data }, { headers: { "Cache-Control": "no-store" } });
}
