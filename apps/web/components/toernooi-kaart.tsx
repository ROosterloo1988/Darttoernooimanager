import Link from "next/link";
import { StatusPil } from "@/components/status-pil";
import { KopieerKnop } from "@/components/kopieer-knop";
import { datumLang } from "@/lib/tijd";
import { inschrijfLink, schermLink } from "@/lib/links";
import type { Toernooi } from "@/lib/toernooi";

export function ToernooiKaart({ t, medewerker }: { t: Toernooi; medewerker?: boolean }) {
  return (
    <div className={`kaart group relative overflow-hidden transition-[transform,border-color,box-shadow] duration-300 ease-zacht hover:-translate-y-0.5 hover:border-white/15 ${t.status === "bezig" ? "ring-1 ring-accent/20" : ""}`}>
      {t.status === "bezig" && <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-40 rounded-full bg-accent/15 blur-3xl" />}
      <Link href={`/toernooien/${t.id}`} className="relative flex gap-4 active:scale-[.99]">
        <DatumTegel datum={t.datum} />
        <div className="min-w-0 flex-1">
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
        </div>
        <span aria-hidden className="self-center text-xl text-gedempt transition-transform duration-300 ease-zacht group-hover:translate-x-1 group-hover:text-tekst">→</span>
      </Link>
      {t.status !== "afgerond" && t.korte_naam && (
        <div className="relative mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-4" data-snelle-links>
          <KopieerKnop tekst={inschrijfLink(t)} label="Inschrijflink kopiëren" />
          <KopieerKnop tekst={schermLink(t)} label="Schermlink kopiëren" />
        </div>
      )}
    </div>
  );
}

const MAAND = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
/** Datum als tegel: dag groot, maand klein. */
function DatumTegel({ datum }: { datum: string }) {
  const [, m, d] = datum.split("-").map(Number);
  return (
    <div aria-hidden className="grid h-16 w-14 shrink-0 place-content-center rounded-2xl bg-white/[0.05] text-center ring-1 ring-white/[0.08]">
      <span className="text-2xl leading-none font-extrabold tabular-nums">{d}</span>
      <span className="mt-1 text-xs font-bold uppercase tracking-wider text-accent">{MAAND[(m || 1) - 1]}</span>
    </div>
  );
}
