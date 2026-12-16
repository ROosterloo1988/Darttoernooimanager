import Link from "next/link";
import { StatusPil } from "@/components/status-pil";
import { KopieerKnop } from "@/components/kopieer-knop";
import { datumLang } from "@/lib/tijd";
import { inschrijfLink, schermLink } from "@/lib/links";
import type { Toernooi } from "@/lib/toernooi";

export function ToernooiKaart({ t, medewerker }: { t: Toernooi; medewerker?: boolean }) {
  return (
    <div className="kaart transition hover:border-gedempt">
      <Link href={`/toernooien/${t.id}`} className="block active:scale-[.99]">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold">{t.naam}</h3>
          <StatusPil status={t.status} />
          {t.oefen && <span className="pil bg-[#1d2f4a] text-[#9cc7ff]" data-oefen>Oefentoernooi</span>}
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
      {t.status !== "afgerond" && t.korte_naam && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-rand pt-3" data-snelle-links>
          <KopieerKnop tekst={inschrijfLink(t)} label="Inschrijflink kopiëren" />
          <KopieerKnop tekst={schermLink(t)} label="Schermlink kopiëren" />
        </div>
      )}
    </div>
  );
}
