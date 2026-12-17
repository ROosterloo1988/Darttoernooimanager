import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { StatusPil } from "@/components/status-pil";
import { Tabbalk } from "@/components/tabbalk";
import { maakServerClient } from "@/lib/supabase/server";

export default async function ToernooiLayout({ children, params }: LayoutProps<"/toernooien/[id]">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  // v2: statistieken zijn er alleen voor tabletwedstrijden (modus tablet, of losse tabletborden)
  const metTablets = t.modus === "tablet" || ((await (await maakServerClient()).from("wedstrijden").select("id", { count: "exact", head: true }).eq("toernooi_id", id)).count ?? 0) > 0;
  return (
    <>
      <p className="mb-2 print:hidden"><Link className="text-sm font-semibold text-gedempt transition-colors hover:text-tekst" href="/dashboard">← Toernooien</Link></p>
      <div className="mb-5 flex flex-wrap items-center gap-3 print:hidden">
        <h1 className="paginakop">{t.naam}</h1>
        <StatusPil status={t.status} />
        {t.oefen && <span className="pil bg-[#1d2f4a] text-[#9cc7ff]" data-oefen>Oefentoernooi</span>}
        {t.eigenaar_id !== p.id && <span className="pil bg-[#3a2d10] text-[#ffd58a]">Je bent medewerker</span>}
      </div>
      <Tabbalk
        basis={`/toernooien/${id}`}
        tabs={[
          { pad: "", label: "Overzicht" },
          { pad: "/inschrijvingen", label: "Inschrijvingen" },
          { pad: "/inchecken", label: "Inchecken" },
          { pad: "/wedstrijdtafel", label: "Wedstrijdtafel" },
          // v2: borden met tablets (alleen in de modus "Tablet per bord"; handmatig blijft zoals 0.99)
          ...(t.modus === "tablet" ? [{ pad: "/borden", label: "Borden" }] : []),
          ...(metTablets ? [{ pad: "/statistieken", label: "Statistieken" }] : []),
          { pad: "/scherm", label: "Publieksscherm" },
        ]}
      />
      {children}
    </>
  );
}
