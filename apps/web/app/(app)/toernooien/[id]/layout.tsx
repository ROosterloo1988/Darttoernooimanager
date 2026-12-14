import Link from "next/link";
import { notFound } from "next/navigation";
import { vereisProfiel } from "@/lib/auth";
import { haalToernooi } from "@/lib/toernooi-data";
import { StatusPil } from "@/components/status-pil";
import { Tabbalk } from "@/components/tabbalk";

export default async function ToernooiLayout({ children, params }: LayoutProps<"/toernooien/[id]">) {
  const p = await vereisProfiel();
  const { id } = await params;
  const t = await haalToernooi(id);
  if (!t) notFound();
  return (
    <>
      <p className="mb-2 print:hidden"><Link className="link" href="/dashboard">← Toernooien</Link></p>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <h1 className="text-2xl font-bold md:text-3xl">{t.naam}</h1>
        <StatusPil status={t.status} />
        {t.eigenaar_id !== p.id && <span className="pil bg-[#3a2d10] text-[#ffd58a]">Je bent medewerker</span>}
      </div>
      <Tabbalk
        basis={`/toernooien/${id}`}
        tabs={[
          { pad: "", label: "Overzicht" },
          { pad: "/inschrijvingen", label: "Inschrijvingen" },
          { pad: "/inchecken", label: "Inchecken" },
          { pad: "/wedstrijdtafel", label: "Wedstrijdtafel" },
          { pad: "/scherm", label: "Publieksscherm" },
        ]}
      />
      {children}
    </>
  );
}
