import { NextResponse } from "next/server";
import { BordApiFout, beurtenOpslaan, fout, tokenUit } from "@/lib/bord/server";
import type { BeurtenVerzoek } from "@/lib/bord/types";
import type { Beurt, LegStart } from "@dart/logica/x01";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const geheel = (x: unknown, min: number, max: number) => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

/** Controleert de vorm van het verzoek; de inhoud rekent de server daarna na met de X01-logica. */
function lees(b: Record<string, unknown>): BeurtenVerzoek | null {
  if (!UUID.test(String(b.wedstrijd ?? "")) || !geheel(b.versie, 1, 1e9)) return null;
  const beurten = Array.isArray(b.beurten) ? (b.beurten as Record<string, unknown>[]) : null;
  const legStarts = Array.isArray(b.legStarts) ? (b.legStarts as Record<string, unknown>[]) : null;
  if (!beurten || !legStarts || beurten.length > 2000 || legStarts.length > 200) return null;
  const lijst: Beurt[] = [];
  for (const x of beurten) {
    if (!UUID.test(String(x.id ?? "")) || !UUID.test(String(x.persoon ?? ""))) return null;
    if (!geheel(x.set, 1, 20) || !geheel(x.leg, 1, 30) || !geheel(x.nr, 0, 500) || !geheel(x.score, 0, 180)) return null;
    if (x.darts != null && !geheel(x.darts, 1, 3)) return null;
    if (x.dubbel != null && !geheel(x.dubbel, 0, 3)) return null;
    lijst.push({
      id: String(x.id), set: x.set as number, leg: x.leg as number, nr: x.nr as number, deelnemer: String(x.deelnemer ?? ""),
      persoon: String(x.persoon), score: x.score as number, darts: (x.darts as number | undefined) ?? undefined,
      dubbel: (x.dubbel as number | null | undefined) ?? null, ongedaan: !!x.ongedaan,
    });
  }
  const starts: LegStart[] = [];
  for (const l of legStarts) {
    if (!geheel(l.set, 1, 20) || !geheel(l.leg, 1, 30) || typeof l.startspelers !== "object" || !l.startspelers) return null;
    const sp: Record<string, string> = {};
    for (const [k, v] of Object.entries(l.startspelers as Record<string, unknown>)) { if (!UUID.test(String(v))) return null; sp[k] = String(v); }
    starts.push({ set: l.set as number, leg: l.leg as number, startspelers: sp });
  }
  return { wedstrijd: String(b.wedstrijd), versie: b.versie as number, begint: b.begint == null ? null : String(b.begint), legStarts: starts, beurten: lijst };
}

/* POST /api/bord/beurten – alle beurten van de wedstrijd op dit bord (na elke beurt, ongedaan maken of correctie). */
export async function POST(req: Request) {
  const token = tokenUit(req);
  if (!token) return fout(401, "Deze tablet is niet gekoppeld.", { ontkoppeld: true });
  const v = lees((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (!v) return fout(400, "Ongeldig verzoek.");
  try {
    return NextResponse.json(await beurtenOpslaan(token, v), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof BordApiFout) return fout(e.status, e.message, e.status === 401 ? { ontkoppeld: true } : {});
    return fout(500, e instanceof Error ? e.message : "Er ging iets mis.");
  }
}
