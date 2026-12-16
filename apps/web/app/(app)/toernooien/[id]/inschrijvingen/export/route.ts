import { NextResponse, type NextRequest } from "next/server";
import { maakServerClient } from "@/lib/supabase/server";
import { actieveLeden, INSCHRIJVING_VELDEN, naamVan, sorteer, weergave, WEERGAVE, type Inschrijving } from "@/lib/inschrijving";
import { tijdstipKort } from "@/lib/tijd";

/** Inschrijvingen als CSV (puntkomma's, opent direct goed in Nederlandse Excel). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/toernooien/[id]/inschrijvingen/export">) {
  const { id } = await ctx.params;
  const supabase = await maakServerClient();
  const { data: t } = await supabase.from("toernooien").select("naam, type").eq("id", id).maybeSingle();
  if (!t) return new NextResponse("Niet gevonden", { status: 404 });
  const { data } = await supabase.from("inschrijvingen").select(INSCHRIJVING_VELDEN).eq("toernooi_id", id).returns<Inschrijving[]>();
  const koppels = t.type === "koppels";
  const cel = (v: string | number | null | undefined) => {
    const s = String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const regels = [
    [...(koppels ? ["Koppel", "Speler 1", "Speler 2"] : ["Naam"]), "Status", "Wachtlijst", "Betaald", "Aanwezig", "E-mail", "Telefoon", "Ingeschreven"].join(";"),
    ...sorteer(data ?? []).map((i) =>
      [...(koppels ? [naamVan(i), actieveLeden(i)[0]?.personen?.naam, actieveLeden(i)[1]?.personen?.naam] : [naamVan(i)]), WEERGAVE[weergave(i)].label, i.wachtlijst_positie, i.betaald_op ? "ja" : "nee", i.aanwezig_op ? "ja" : "nee", i.email, i.telefoon, tijdstipKort(i.aangemeld_op)].map(cel).join(";"),
    ),
  ];
  const bestand = `inschrijvingen-${t.naam.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`;
  return new NextResponse("﻿" + regels.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${bestand}"` },
  });
}
