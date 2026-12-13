import { notFound } from "next/navigation";
import { haalInschrijfInfo } from "@/lib/inschrijfpagina";
import { ToernooiKop } from "@/components/toernooi-kop";

export const metadata = { title: "Ingeschreven", robots: { index: false } };

export default async function Bedankt({ params, searchParams }: PageProps<"/inschrijven/[slug]/bedankt">) {
  const { slug } = await params;
  const sp = await searchParams;
  const i = await haalInschrijfInfo(slug);
  if (!i) notFound();
  const wacht = sp.status === "wachtlijst";
  return (
    <>
      <ToernooiKop i={i} />
      <div className="kaart text-center">
        <div className="text-5xl" aria-hidden>{wacht ? "⏳" : "🎯"}</div>
        <h2 className="mt-2 text-2xl font-bold">{wacht ? "Je staat op de wachtlijst" : "Je bent ingeschreven!"}</h2>
        <p className="mt-2 text-lg">
          {wacht
            ? `Je staat op plek ${typeof sp.positie === "string" ? sp.positie : "?"} van de wachtlijst. Komt er een plek vrij, dan schuif je automatisch door en krijg je een mail.`
            : "Tot op het toernooi!"}
        </p>
        <p className="mt-3 text-gedempt">
          {sp.mail === "1"
            ? "Je ontvangt een bevestiging per mail, met een link om je af te melden als je toch niet kunt."
            : "De bevestigingsmail kon niet worden verstuurd. Je inschrijving is wel ontvangen."}
        </p>
      </div>
    </>
  );
}
