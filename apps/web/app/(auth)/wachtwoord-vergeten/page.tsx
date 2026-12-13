import Link from "next/link";
import { wachtwoordVergeten } from "@/lib/acties/auth";
import { Meldingen } from "@/components/meldingen";

export const metadata = { title: "Wachtwoord vergeten" };

export default async function WachtwoordVergeten({ searchParams }: PageProps<"/wachtwoord-vergeten">) {
  const sp = await searchParams;
  return (
    <>
      <h2 className="mb-2 text-xl font-bold">Wachtwoord vergeten</h2>
      <p className="mb-4 text-gedempt">Vul je e-mailadres in. Je krijgt een mail met een link om een nieuw wachtwoord in te stellen.</p>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <form action={wachtwoordVergeten} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">E-mailadres</label>
          <input className="invoer" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <button className="knop-primair w-full">Stuur link</button>
      </form>
      <p className="mt-5 text-center"><Link className="link" href="/inloggen">Terug naar inloggen</Link></p>
    </>
  );
}
