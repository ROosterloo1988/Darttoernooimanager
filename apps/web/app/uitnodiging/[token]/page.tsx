import Link from "next/link";
import { huidigeGebruiker } from "@/lib/auth";
import { maakServerClient } from "@/lib/supabase/server";
import { uitnodigingAccepteren } from "@/lib/acties/toernooien";
import { Meldingen } from "@/components/meldingen";

export const metadata = { title: "Uitnodiging" };

export default async function Uitnodiging({ params, searchParams }: PageProps<"/uitnodiging/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const [{ data }, ik] = await Promise.all([supabase.rpc("uitnodiging_info", { p_token: token }), huidigeGebruiker()]);
  const info = (data as { toernooi_naam: string; organisatie: string; email: string; geldig: boolean }[] | null)?.[0];
  const terug = encodeURIComponent(`/uitnodiging/${token}`);
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="kaart w-full max-w-md">
        <h1 className="mb-3 text-2xl font-bold">Uitnodiging als medewerker</h1>
        <Meldingen fout={sp.fout} ok={sp.ok} />
        {!info ? (
          <p className="text-gedempt">Deze uitnodiging bestaat niet (meer). Vraag de organisator om een nieuwe link.</p>
        ) : !info.geldig ? (
          <p className="text-gedempt">Deze uitnodiging is al gebruikt of verlopen. Vraag de organisator om een nieuwe link.</p>
        ) : (
          <>
            <p className="mb-4">
              <b>{info.organisatie || "Een organisator"}</b> nodigt je uit om mee te helpen bij het toernooi <b>{info.toernooi_naam}</b>.
            </p>
            <p className="mb-4 text-gedempt">De uitnodiging is voor <b className="text-tekst">{info.email}</b>.</p>
            {ik ? (
              ik.email.toLowerCase() === info.email.toLowerCase() ? (
                <form action={uitnodigingAccepteren.bind(null, token)}>
                  <button className="knop-primair w-full">Uitnodiging accepteren</button>
                </form>
              ) : (
                <p className="melding-fout">Je bent ingelogd als {ik.email}. Log uit en log in met {info.email} om de uitnodiging te accepteren.</p>
              )
            ) : (
              <div className="flex flex-col gap-2">
                <Link className="knop-primair" href={`/inloggen?volgende=${terug}`}>Inloggen om te accepteren</Link>
                <Link className="knop" href={`/registreren?volgende=${terug}`}>Nog geen account? Account aanmaken</Link>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
