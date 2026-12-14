import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { uitloggen } from "@/lib/acties/auth";
import { Navigatie } from "@/components/navigatie";
import { logoUrl } from "@/lib/logo";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const p = await vereisProfiel();
  const items = [
    { href: "/dashboard", label: "Toernooien" },
    { href: "/historie", label: "Historie" },
    { href: "/spelers", label: "Spelers" },
    { href: "/sponsoren", label: "Sponsoren" },
    { href: "/account", label: "Account" },
    ...(p.rol === "beheerder" ? [{ href: "/beheer", label: "Beheer" }] : []),
  ];
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-rand bg-achtergrond/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
          <Link href="/dashboard" className="flex min-h-12 items-center gap-2 text-lg font-bold">
            {p.logo_pad ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl(p.logo_pad)!} alt="" className="h-9 w-auto max-w-24 object-contain" />
            ) : <span aria-hidden>🎯</span>}
            <span>{p.organisatie_naam || "Darttoernooi"}</span>
          </Link>
          <div className="order-3 w-full md:order-none md:w-auto md:flex-1">
            <Navigatie items={items} />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-sm text-gedempt sm:inline">{p.naam || p.email}</span>
            <form action={uitloggen}>
              <button className="knop-klein">Uitloggen</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 md:px-5">{children}</main>
    </>
  );
}
