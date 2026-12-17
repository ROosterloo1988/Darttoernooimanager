import { OfflineWissen } from "@/components/pwa";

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
        <div className="mb-7 text-center">
          <div aria-hidden className="relative mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-accent/35 to-info/25 text-3xl ring-1 ring-white/15 shadow-[0_20px_50px_-18px_rgb(52_211_153/.8)]">
            🎯
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight">
            <span className="bg-gradient-to-r from-white via-white to-accent bg-clip-text text-transparent">Darttoernooi</span>
          </h1>
          <p className="mt-2 text-gedempt">Van inschrijving tot finale. Live op elk bord.</p>
        </div>
        <div className="kaart backdrop-blur-xl">{children}</div>
        <OfflineWissen />
      </div>
    </main>
  );
}
