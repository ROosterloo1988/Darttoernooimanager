import { Dartbord } from "@/components/dartbord";
import { logoUrl } from "@/lib/logo";

/** QR-code (svg van qrSvg(..., true)) met in het midden het sponsorlogo, of anders een dartbord.
 *  Het middenvlak is hooguit 30% × 20% (±6% van de code): ruim binnen de foutcorrectie H. */
export function QrMetLogo({ svg, logo, className = "", label }: { svg: string; logo: { naam: string; logo_pad: string } | null; className?: string; label?: string }) {
  return (
    <div className={`relative ${className}`} aria-label={label} data-qr-logo={logo ? "sponsor" : "dartbord"}>
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {logo ? (
          <span className="flex h-[20%] w-[30%] items-center justify-center rounded-[12%] bg-white p-[2%]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl(logo.logo_pad)!} alt={logo.naam} className="max-h-full max-w-full object-contain" />
          </span>
        ) : (
          <span className="flex aspect-square w-[22%] items-center justify-center rounded-full bg-white p-[1.2%]">
            <Dartbord className="h-full w-full" />
          </span>
        )}
      </div>
    </div>
  );
}
