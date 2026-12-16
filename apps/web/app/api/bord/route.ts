import { NextResponse } from "next/server";
import { bordVoorTablet, fout, tokenUit } from "@/lib/bord/server";

/* POST /api/bord – de tablet haalt zijn bord op (bij elk seintje en elke 20 s) en meldt zijn status. */
export async function POST(req: Request) {
  const token = tokenUit(req);
  if (!token) return fout(401, "Deze tablet is niet gekoppeld.", { ontkoppeld: true });
  const body = (await req.json().catch(() => ({}))) as { status?: unknown };
  try {
    const antwoord = await bordVoorTablet(token, body.status ?? null);
    if (!antwoord) return fout(401, "Deze tablet is ontkoppeld. Koppel hem opnieuw met een code.", { ontkoppeld: true });
    return NextResponse.json(antwoord, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fout(500, e instanceof Error ? e.message : "Er ging iets mis.");
  }
}
