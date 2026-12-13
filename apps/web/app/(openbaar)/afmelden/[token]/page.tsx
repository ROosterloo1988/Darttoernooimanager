import { maakServerClient } from "@/lib/supabase/server";
import { openbaarAfmelden } from "@/lib/acties/inschrijvingen";
import { Meldingen } from "@/components/meldingen";
import { datumLang } from "@/lib/tijd";

export const metadata = { title: "Afmelden", robots: { index: false } };

export default async function Afmelden({ params, searchParams }: PageProps<"/afmelden/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const supabase = await maakServerClient();
  const { data } = await supabase.rpc("afmeld_info", { p_token: token });
  const i = (data as { naam: string; toernooi: string; datum: string; status: string; mag_afmelden: boolean }[] | null)?.[0];
  return (
    <div className="kaart text-center">
      <h1 className="mb-3 text-2xl font-bold">Afmelden</h1>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      {!i ? (
        <p className="text-gedempt">Deze link is niet (meer) geldig.</p>
      ) : i.status === "afgemeld" ? (
        <p className="text-lg">{i.naam} is afgemeld voor <b>{i.toernooi}</b>.</p>
      ) : !i.mag_afmelden ? (
        <p className="text-lg">Afmelden voor <b>{i.toernooi}</b> kan niet meer online. Laat het de organisatie weten.</p>
      ) : (
        <>
          <p className="mb-4 text-lg">
            Wil je <b>{i.naam}</b> afmelden voor <b>{i.toernooi}</b> op <span className="whitespace-nowrap">{datumLang(i.datum)}</span>?
            {i.status === "wachtlijst" && " Je staat nu op de wachtlijst."}
          </p>
          <form action={openbaarAfmelden.bind(null, token)}>
            <button className="knop-gevaar w-full text-lg">Ja, afmelden</button>
          </form>
          <p className="mt-3 text-sm text-gedempt">Je plek gaat dan naar de eerste op de wachtlijst.</p>
        </>
      )}
    </div>
  );
}
