import { NextResponse } from "next/server";
import { GEEN_SLEUTEL, fout, nieuwToken, teVaak, tokenHash } from "@/lib/bord/server";
import { maakAdminClient } from "@/lib/supabase/admin";

/* POST /api/bord/koppelen { code, naam } – koppelt deze tablet aan het bord van de code en geeft het token. */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "?";
  if (teVaak("koppel:" + ip)) return fout(429, "Te veel pogingen. Wacht tien minuten en probeer het opnieuw.");
  const body = (await req.json().catch(() => ({}))) as { code?: unknown; naam?: unknown };
  const code = String(body.code ?? "").replace(/\D/g, "");
  if (!/^[0-9]{6}$/.test(code)) return fout(400, "Vul de 6 cijfers van de koppelcode in.");
  const naam = String(body.naam ?? "").trim().slice(0, 40);
  const sb = maakAdminClient();
  if (!sb) return fout(503, GEEN_SLEUTEL);
  const token = nieuwToken();
  const { data, error } = await sb.rpc("bord_api_koppelen", { p_code: code, p_token_hash: tokenHash(token), p_naam: naam });
  if (error) return fout(400, error.message);
  const d = data as { bord: number; kanaal: string };
  return NextResponse.json({ token, bord: d.bord, kanaal: d.kanaal }, { headers: { "Cache-Control": "no-store" } });
}
