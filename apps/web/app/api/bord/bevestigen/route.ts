import { NextResponse } from "next/server";
import { BordApiFout, bevestigen, fout, tokenUit } from "@/lib/bord/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* POST /api/bord/bevestigen { wedstrijd } – de uitslag van een uitgespeelde wedstrijd doorzetten naar het toernooi. */
export async function POST(req: Request) {
  const token = tokenUit(req);
  if (!token) return fout(401, "Deze tablet is niet gekoppeld.", { ontkoppeld: true });
  const body = (await req.json().catch(() => ({}))) as { wedstrijd?: unknown };
  const wedstrijd = String(body.wedstrijd ?? "");
  if (!UUID.test(wedstrijd)) return fout(400, "Ongeldig verzoek.");
  try {
    return NextResponse.json(await bevestigen(token, wedstrijd), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof BordApiFout) return fout(e.status, e.message, e.status === 401 ? { ontkoppeld: true } : {});
    return fout(500, e instanceof Error ? e.message : "Er ging iets mis.");
  }
}
