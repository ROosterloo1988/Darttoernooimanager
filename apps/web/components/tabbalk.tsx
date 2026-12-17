"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabbalk({ basis, tabs }: { basis: string; tabs: { pad: string; label: string }[] }) {
  const pad = usePathname();
  return (
    <nav className="mb-6 flex w-full max-w-full gap-1 overflow-x-auto rounded-full bg-white/[0.035] p-1 ring-1 ring-white/[0.07] md:w-fit print:hidden" style={{ scrollbarWidth: "none" }} aria-label="Toernooimenu">
      {tabs.map((t) => {
        const href = basis + t.pad;
        const actief = t.pad === "" ? pad === basis || pad === basis + "/bewerken" : pad.startsWith(href);
        return (
          <Link
            key={t.pad}
            href={href}
            aria-current={actief ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center rounded-full px-4 font-semibold transition-[background-color,color,box-shadow] duration-200 ease-zacht ${actief ? "bg-white/[0.1] text-tekst shadow-[inset_0_1px_0_rgb(255_255_255/.08),0_6px_16px_-8px_rgb(0_0_0/.8)]" : "text-gedempt hover:bg-white/[0.04] hover:text-tekst"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
