import Link from "next/link";
import { StatusPil } from "@/components/status-pil";
import { datumLang } from "@/lib/tijd";
import type { Toernooi } from "@/lib/toernooi";

export function ToernooiKaart({ t, medewerker }: { t: Toernooi; medewerker?: boolean }) {
  return (
    <Link href={`/toernooien/${t.id}`} className="kaart block transition hover:border-gedempt active:scale-[.99]">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold">{t.naam}</h3>
        <StatusPil status={t.status} />
        {medewerker && <span className="pil bg-[#3a2d10] text-[#ffd58a]">Medewerker</span>}
      </div>
      <p className="mt-1 text-gedempt first-letter:uppercase">
        {datumLang(t.datum)}
        {t.starttijd ? `, ${t.starttijd.slice(0, 5)} uur` : ""}
      </p>
      <p className="text-gedempt">
        {t.locatie || "Locatie nog niet ingevuld"} · {t.borden} bord{t.borden === 1 ? "" : "en"}
        {t.max_deelnemers ? ` · max. ${t.max_deelnemers} deelnemers` : ""}
      </p>
    </Link>
  );
}
