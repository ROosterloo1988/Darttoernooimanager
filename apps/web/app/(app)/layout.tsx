import Link from "next/link";
import { vereisProfiel } from "@/lib/auth";
import { uitloggen } from "@/lib/acties/auth";
import { Navigatie } from "@/components/navigatie";
import { logoUrl } from "@/lib/logo";
import { FlightboardIcoon, Woordmerk } from "@/components/merk";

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
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-achtergrond/70 backdrop-blur-xl backdrop-saturate-150 print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 md:px-5">
          <Link href="/dashboard" className="group flex min-h-12 items-center gap-2.5 text-lg font-bold tracking-tight" aria-label={`Flightboard – ${p.organisatie_naam || "dashboard"}`}>
            <FlightboardIcoon className="size-9 transition-transform duration-300 ease-zacht group-hover:-rotate-6" />
            <Woordmerk className={p.organisatie_naam || p.logo_pad ? "hidden xl:inline" : ""} />
            {(p.organisatie_naam || p.logo_pad) && (
              <>
                <span aria-hidden className="hidden h-6 w-px bg-white/15 xl:block" />
                {p.logo_pad && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl(p.logo_pad)!} alt="" className="h-8 w-auto max-w-20 rounded-md object-contain" />
                )}
                {p.organisatie_naam && <span className="font-semibold text-tekst/90">{p.organisatie_naam}</span>}
              </>
            )}
          </Link>
          <div className="order-3 w-full md:order-none md:w-auto md:flex-1">
            <Navigatie items={items} />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-2 text-sm text-gedempt sm:flex">
              <span aria-hidden className="grid size-8 place-items-center rounded-full bg-white/[0.06] text-xs font-bold text-tekst ring-1 ring-white/10">{(p.naam || p.email).trim().charAt(0).toUpperCase()}</span>
              {p.naam || p.email}
            </span>
            <form action={uitloggen}>
              <button className="knop-klein">Uitloggen</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 animate-verschijn px-3 py-6 md:px-5 md:py-8">{children}</main>
    </>
  );
}
