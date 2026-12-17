import { MogelijkGemaakt } from "@/components/merk";

export default function OpenbaarLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 justify-center p-4 md:py-10">
      <div className="flex w-full max-w-xl flex-col">
        {children}
        <footer className="mt-auto pb-2 print:hidden"><MogelijkGemaakt /></footer>
      </div>
    </main>
  );
}
