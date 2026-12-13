"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabbalk({ basis, tabs }: { basis: string; tabs: { pad: string; label: string }[] }) {
  const pad = usePathname();
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-rand print:hidden" aria-label="Toernooimenu">
      {tabs.map((t) => {
        const href = basis + t.pad;
        const actief = t.pad === "" ? pad === basis || pad === basis + "/bewerken" : pad.startsWith(href);
        return (
          <Link
            key={t.pad}
            href={href}
            aria-current={actief ? "page" : undefined}
            className={`-mb-px flex min-h-12 shrink-0 items-center border-b-4 px-4 font-semibold ${actief ? "border-accent text-tekst" : "border-transparent text-gedempt hover:text-tekst"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
