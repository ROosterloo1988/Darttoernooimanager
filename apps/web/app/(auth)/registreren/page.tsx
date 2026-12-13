import Link from "next/link";
import { registreren } from "@/lib/acties/auth";
import { Meldingen } from "@/components/meldingen";
import { veiligPad } from "@/lib/veilig";

export const metadata = { title: "Account aanmaken" };

export default async function Registreren({ searchParams }: PageProps<"/registreren">) {
  const sp = await searchParams;
  const volgende = veiligPad(typeof sp.volgende === "string" ? sp.volgende : null);
  return (
    <>
      <h2 className="mb-4 text-xl font-bold">Account aanmaken</h2>
      <Meldingen fout={sp.fout} ok={sp.ok} />
      <form action={registreren} className="space-y-4">
        <input type="hidden" name="volgende" value={volgende} />
        <div>
          <label className="label" htmlFor="naam">Je naam</label>
          <input className="invoer" id="naam" name="naam" autoComplete="name" required maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor="organisatie_naam">Naam vereniging of organisatie (optioneel)</label>
          <input className="invoer" id="organisatie_naam" name="organisatie_naam" maxLength={120} placeholder="Bijv. Dartclub De Pijl" />
          <p className="mt-1 text-sm text-gedempt">Wordt getoond op inschrijfpagina&apos;s en het publieksscherm. Ben je alleen medewerker, laat dit dan leeg.</p>
        </div>
        <div>
          <label className="label" htmlFor="email">E-mailadres</label>
          <input className="invoer" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="wachtwoord">Wachtwoord (minimaal 8 tekens)</label>
          <input className="invoer" id="wachtwoord" name="wachtwoord" type="password" autoComplete="new-password" minLength={8} required />
        </div>
        <div>
          <label className="label" htmlFor="wachtwoord2">Herhaal wachtwoord</label>
          <input className="invoer" id="wachtwoord2" name="wachtwoord2" type="password" autoComplete="new-password" minLength={8} required />
        </div>
        <button className="knop-primair w-full">Account aanmaken</button>
      </form>
      <p className="mt-5 text-center text-gedempt">
        Al een account? <Link className="link" href={`/inloggen?volgende=${encodeURIComponent(volgende)}`}>Inloggen</Link>
      </p>
    </>
  );
}
