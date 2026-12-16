import { NextResponse } from "next/server";
import { GEEN_SLEUTEL, fout, tokenHash, tokenUit } from "@/lib/bord/server";
import { maakAdminClient } from "@/lib/supabase/admin";

/* POST /api/bord/ontkoppelen – de tablet ontkoppelt zichzelf. */
export async function POST(req: Request) {
  const token = tokenUit(req);
  if (!token) return NextResponse.json({ ok: true });
  const sb = maakAdminClient();
  if (!sb) return fout(503, GEEN_SLEUTEL);
  const { error } = await sb.rpc("bord_api_ontkoppelen", { p_token_hash: tokenHash(token) });
  if (error) return fout(400, error.message);
  return NextResponse.json({ ok: true });
}
