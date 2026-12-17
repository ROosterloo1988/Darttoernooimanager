import { OfflineWissen } from "@/components/pwa";
import { LogoMetTagline } from "@/components/merk";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
      {/* dartbord-motief: zachte ringen achter het formulier */}
      <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[min(130vw,980px)] -translate-x-1/2 -translate-y-1/2 opacity-60"
        style={{
          background: "repeating-radial-gradient(circle, rgb(255 255 255 / .035) 0 1px, transparent 1px 60px)",
          maskImage: "radial-gradient(circle, #000 0%, transparent 68%)",
          WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 68%)",
        }} />
      <div className="w-full max-w-md animate-verschijn">
        <div className="mb-7">
          <LogoMetTagline />
        </div>
        <div className="kaart backdrop-blur-xl">{children}</div>
        <OfflineWissen />
      </div>
    </main>
  );
}
