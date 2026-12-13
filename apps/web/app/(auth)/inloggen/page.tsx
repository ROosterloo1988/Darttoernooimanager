import Link from "next/link";
import { inloggen } from "@/lib/acties/auth";
import { Meldingen } from "@/components/meldingen";
import { veiligPad } from "@/lib/veilig";

export const metadata = { title: "Inloggen" };

export default async function Inloggen({ searchParams }: PageProps<"/inloggen">) {
  const sp = await searchParams;
  const volgende = veiligPad(typeof sp.volgende === "string" ? sp.volgende : null);
  return (
    <>
      <h2 className="mb-4 text-xl font-bold">Inloggen</h2>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <form action={inloggen} className="space-y-4">
        <input type="hidden" name="volgende" value={volgende} />
        <div>
          <label className="label" htmlFor="email">E-mailadres</label>
          <input className="invoer" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="wachtwoord">Wachtwoord</label>
          <input className="invoer" id="wachtwoord" name="wachtwoord" type="password" autoComplete="current-password" required />
        </div>
        <button className="knop-primair w-full">Inloggen</button>
      </form>
      <div className="mt-5 flex flex-col gap-2 text-center">
        <Link className="link" href="/wachtwoord-vergeten">Wachtwoord vergeten?</Link>
        <span className="text-gedempt">
          Nog geen account? <Link className="link" href={`/registreren?volgende=${encodeURIComponent(volgende)}`}>Account aanmaken</Link>
        </span>
      </div>
    </>
  );
}
