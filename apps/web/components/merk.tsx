import { MERK } from "@/lib/merk";

/* Logo-onderdelen van Flightboard. Het icoon is een los SVG-bestand (public/merk), het woordmerk is gewone tekst. */

/** Het icoon; `scorebord` is de omgekeerde variant van de Scorebord-app (bordtablet). */
export function FlightboardIcoon({ className = "size-9", scorebord = false }: { className?: string; scorebord?: boolean }) {
  const src = scorebord ? "/merk/flightboard-scorebord.svg" : "/merk/flightboard-icoon.svg";
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" aria-hidden className={className} draggable={false} />;
}

export function Woordmerk({ className = "" }: { className?: string }) {
  return <span className={"font-extrabold tracking-[-0.04em] " + className}>Flight<span className="merk-verloop">board</span></span>;
}

export function Tagline({ className = "" }: { className?: string }) {
  return (
    <span className={"inline-flex items-center gap-2 " + className}>
      {MERK.tagline}
      <span aria-hidden className="relative inline-flex size-2">
        <span className="absolute inset-0 animate-ping rounded-full bg-accent/60 motion-reduce:hidden" />
        <span className="relative inline-block size-2 rounded-full bg-accent" />
      </span>
    </span>
  );
}

/** Groot logo met tagline (inloggen, registreren). */
export function LogoMetTagline() {
  return (
    <div className="flex flex-col items-center text-center" data-merk="logo">
      <FlightboardIcoon className="size-20 drop-shadow-[0_18px_40px_rgb(45_212_191/.35)]" />
      <h1 className="mt-4 text-[2.6rem] leading-none"><Woordmerk /></h1>
      <p className="mt-2.5 text-gedempt"><Tagline /></p>
    </div>
  );
}

/** Kleine regel onder openbare pagina's. */
export function MogelijkGemaakt() {
  return (
    <p className="mt-10 flex items-center justify-center gap-2 text-sm text-gedempt/80" data-merk="voet">
      <FlightboardIcoon className="size-5 opacity-90" />
      <span>Mogelijk gemaakt door <Woordmerk className="text-tekst/90" /></span>
    </p>
  );
}
