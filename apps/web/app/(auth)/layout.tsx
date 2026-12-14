import { OfflineWissen } from "@/components/pwa";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="text-4xl" aria-hidden>🎯</div>
          <h1 className="text-2xl font-bold">Darttoernooi</h1>
          <p className="text-gedempt">Toernooien organiseren, van inschrijving tot finale</p>
        </div>
        <div className="kaart">{children}</div>
        <OfflineWissen />
      </div>
    </main>
  );
}
