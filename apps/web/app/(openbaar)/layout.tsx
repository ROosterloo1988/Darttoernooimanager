export default function OpenbaarLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 justify-center p-4 md:py-10">
      <div className="w-full max-w-xl">{children}</div>
    </main>
  );
}
