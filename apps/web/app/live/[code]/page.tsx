import type { Metadata } from "next";
import { maakServerClient } from "@/lib/supabase/server";
import { Livepagina, type LiveData } from "@/components/live/livepagina";

export const dynamic = "force-dynamic";

const CODE = /^[A-HJ-NP-Za-hj-np-z2-9]{6}$/;

async function ophalen(code: string): Promise<LiveData | null> {
  if (!CODE.test(code)) return null;
  const supabase = await maakServerClient();
  const { data } = await supabase.rpc("live_ophalen", { p_code: code.toUpperCase() });
  return (data as LiveData | null) ?? null;
}

export async function generateMetadata({ params }: PageProps<"/live/[code]">): Promise<Metadata> {
  const { code } = await params;
  const d = await ophalen(code);
  return { title: d ? `${d.naam} – live` : "Live meekijken", robots: { index: false, follow: false } };
}

/** Openbare livepagina voor kijkers (telefoon). Alleen als de organisator live meekijken heeft aangezet. */
export default async function LivePagina({ params }: PageProps<"/live/[code]">) {
  const { code } = await params;
  const d = await ophalen(code);
  if (!d) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8 text-center" data-live-weg>
        <div>
          <h1 className="text-2xl font-bold">Live meekijken is niet (meer) beschikbaar</h1>
          <p className="mt-3 text-gedempt">Controleer de link, of vraag de organisator om de nieuwe link.</p>
        </div>
      </main>
    );
  }
  return <Livepagina code={code.toUpperCase()} begin={d} />;
}
