import Link from "next/link";
import { uitloggen } from "@/lib/acties/auth";

export const metadata = { title: "Account geblokkeerd" };

export default function Geblokkeerd() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="kaart max-w-md text-center">
        <h1 className="mb-2 text-2xl font-bold">Account geblokkeerd</h1>
        <p className="mb-4 text-gedempt">Dit account is door de platformbeheerder geblokkeerd. Neem contact op met de beheerder als je denkt dat dit een vergissing is.</p>
        <form action={uitloggen}><button className="knop">Uitloggen</button></form>
        <p className="mt-4"><Link className="link" href="/inloggen">Naar inloggen</Link></p>
      </div>
    </main>
  );
}
