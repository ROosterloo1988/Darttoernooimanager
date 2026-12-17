"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Navigatie({ items }: { items: { href: string; label: string }[] }) {
  const pad = usePathname();
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto" style={{ scrollbarWidth: "none" }} aria-label="Hoofdmenu">
      {items.map((i) => {
        const actief = pad === i.href || pad.startsWith(i.href + "/");
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`relative flex min-h-11 shrink-0 items-center rounded-full px-4 font-semibold transition-colors duration-200 ${actief ? "bg-white/[0.08] text-tekst shadow-[inset_0_1px_0_rgb(255_255_255/.06)] ring-1 ring-white/10" : "text-gedempt hover:bg-white/[0.04] hover:text-tekst"}`}
            aria-current={actief ? "page" : undefined}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
