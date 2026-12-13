import { wachtwoordInstellen } from "@/lib/acties/auth";
import { Meldingen } from "@/components/meldingen";
import { vereisProfiel } from "@/lib/auth";

export const metadata = { title: "Nieuw wachtwoord" };

export default async function WachtwoordHerstellen({ searchParams }: PageProps<"/wachtwoord-herstellen">) {
  const p = await vereisProfiel();
  const sp = await searchParams;
  return (
    <>
      <h2 className="mb-2 text-xl font-bold">Nieuw wachtwoord instellen</h2>
      <p className="mb-4 text-gedempt">Voor {p.email}</p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <form action={wachtwoordInstellen} className="space-y-4">
        <div>
          <label className="label" htmlFor="wachtwoord">Nieuw wachtwoord (minimaal 8 tekens)</label>
          <input className="invoer" id="wachtwoord" name="wachtwoord" type="password" autoComplete="new-password" minLength={8} required />
        </div>
        <div>
          <label className="label" htmlFor="wachtwoord2">Herhaal wachtwoord</label>
          <input className="invoer" id="wachtwoord2" name="wachtwoord2" type="password" autoComplete="new-password" minLength={8} required />
        </div>
        <button className="knop-primair w-full">Wachtwoord opslaan</button>
      </form>
    </>
  );
}
