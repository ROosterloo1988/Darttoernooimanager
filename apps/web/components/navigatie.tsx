"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Navigatie({ items }: { items: { href: string; label: string }[] }) {
  const pad = usePathname();
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto" aria-label="Hoofdmenu">
      {items.map((i) => {
        const actief = pad === i.href || pad.startsWith(i.href + "/");
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`flex min-h-12 shrink-0 items-center rounded-xl px-4 font-semibold ${actief ? "bg-vlak2 text-tekst" : "text-gedempt hover:text-tekst"}`}
            aria-current={actief ? "page" : undefined}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
