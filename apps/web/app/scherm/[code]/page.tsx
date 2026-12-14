import type { Metadata } from "next";
import { maakServerClient } from "@/lib/supabase/server";
import { Publieksscherm, type SchermData } from "@/components/publieksscherm/publieksscherm";

export const dynamic = "force-dynamic";

async function ophalen(code: string): Promise<SchermData | null> {
  if (!/^[0-9a-f]{64}$/.test(code)) return null;
  const supabase = await maakServerClient();
  const { data } = await supabase.rpc("scherm_ophalen", { p_code: code });
  return (data as SchermData | null) ?? null;
}

export async function generateMetadata({ params }: PageProps<"/scherm/[code]">): Promise<Metadata> {
  const { code } = await params;
  const d = await ophalen(code);
  return { title: d ? `${d.naam} – publieksscherm` : "Publieksscherm", robots: { index: false, follow: false } };
}

/** Openbaar publieksscherm voor tv of beamer. Alleen te openen met de schermcode van het toernooi. */
export default async function SchermPagina({ params, searchParams }: PageProps<"/scherm/[code]">) {
  const { code } = await params;
  const zoek = await searchParams;
  const d = await ophalen(code);
  if (!d) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8 text-center">
        <div>
          <h1 className="text-3xl font-bold">Dit publieksscherm bestaat niet (meer)</h1>
          <p className="mt-3 text-gedempt">Controleer de link. Is de schermlink vernieuwd, vraag dan de organisator om de nieuwe link.</p>
        </div>
      </main>
    );
  }
  const vast = typeof zoek.pagina === "string" ? zoek.pagina : null;
  const voorbeeld = zoek.voorbeeld === "1";
  return <Publieksscherm code={code} begin={d} vast={vast} voorbeeld={voorbeeld} />;
}
