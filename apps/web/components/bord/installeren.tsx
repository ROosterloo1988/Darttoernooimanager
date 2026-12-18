"use client";
/*
 * De Scorebord-app (bordtablet) installeren, los van de beheer-app.
 * - Chrome/Edge (Android): knop die de installatievraag van de browser opent (beforeinstallprompt, opgevangen in app/bord/layout).
 * - Op Android kan de Scorebord-app niet naast de beheer-app: die omvat de hele site, dus Chrome ziet /bord als
 *   "al geïnstalleerd". Een bordtablet heeft de beheer-app niet nodig: we leggen uit dat die eraf moet.
 *   Dat de beheer-app er staat, zien we doordat we erin draaien, of via navigator.getInstalledRelatedApps().
 * - Anders (bijv. Safari, of de vraag is eerder weggeklikt): korte tip via het menu van de browser.
 */
import { useEffect, useState } from "react";

type Installatie = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Gerelateerd = { platform: string; url?: string; id?: string };
declare global {
  interface Window { __fbInstallatie?: Installatie | null }
  interface Navigator { getInstalledRelatedApps?: () => Promise<Gerelateerd[]> }
}

const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const modus = (m: string) => window.matchMedia(`(display-mode: ${m})`).matches;

export type ScorebordApp = {
  /** de browser kan de app nu installeren */
  kan: boolean;
  /** draait als geïnstalleerde Scorebord-app */
  alsApp: boolean;
  /** geopend binnen de beheer-app (Android/Chrome) */
  inBeheerApp: boolean;
  /** de beheer-app staat op dit apparaat (gemeld door de browser) */
  beheerAppAanwezig: boolean;
  /** iPad/iPhone (pas bekend na het laden, zodat server en browser hetzelfde tonen) */
  ios: boolean;
  installeer: () => Promise<void>;
};

export function useScorebordApp(): ScorebordApp {
  const [s, setS] = useState({ kan: false, alsApp: false, inBeheerApp: false, beheerAppAanwezig: false, ios: false });
  useEffect(() => {
    let weg = false;
    const bijwerken = () => {
      const fullscreen = modus("fullscreen"), standalone = modus("standalone");
      setS((o) => ({
        ...o,
        kan: !!window.__fbInstallatie,
        // de Scorebord-app opent schermvullend; op iPad/iPhone is elke beginscherm-app "standalone"
        alsApp: fullscreen || (standalone && ios()),
        inBeheerApp: standalone && !fullscreen && !ios(),
        ios: ios(),
      }));
    };
    bijwerken();
    window.addEventListener("fb-installatie", bijwerken);
    navigator.getInstalledRelatedApps?.()
      .then((apps) => { if (!weg) setS((o) => ({ ...o, beheerAppAanwezig: apps.some((a) => a.platform === "webapp") })); })
      .catch(() => {});
    return () => { weg = true; window.removeEventListener("fb-installatie", bijwerken); };
  }, []);
  const installeer = async () => {
    const e = window.__fbInstallatie;
    if (!e) return;
    await e.prompt();
    await e.userChoice.catch(() => null);
    window.__fbInstallatie = null;
    window.dispatchEvent(new Event("fb-installatie"));
  };
  return { ...s, installeer };
}

const Stappen = () => (
  <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-gedempt">
    <li>Houd het icoon van de <b className="text-tekst">Flightboard</b>-app op het beginscherm ingedrukt en kies <b className="text-tekst">Verwijderen</b>.</li>
    <li>Open <b className="text-tekst">{typeof location !== "undefined" ? location.host : ""}/bord</b> in Chrome.</li>
    <li>Tik op <b className="text-tekst">Scorebord-app installeren</b> (of ⋮ → <b className="text-tekst">App installeren</b>).</li>
  </ol>
);

/** Blok onder het koppelscherm. */
export function ScorebordInstalleren() {
  const app = useScorebordApp();
  if (app.alsApp) return null;
  if (app.kan) {
    return (
      <div className="mt-6 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10" data-scorebord-installeren="knop">
        <button type="button" className="knop-primair w-full text-lg" onClick={() => void app.installeer()}>📲 Scorebord-app installeren</button>
        <p className="mt-2 text-sm text-gedempt">Eigen app met eigen icoon op het beginscherm, schermvullend, los van de beheer-app.</p>
      </div>
    );
  }
  if (app.inBeheerApp || app.beheerAppAanwezig) {
    return (
      <div className="mt-6 rounded-2xl bg-let-op/10 p-4 text-left text-sm ring-1 ring-let-op/30" data-scorebord-installeren="beheer-app">
        <p>
          <b>{app.inBeheerApp ? "Je bent nu in de Flightboard-beheerapp." : "Op deze tablet staat de Flightboard-beheerapp."}</b>{" "}
          Zolang die erop staat, kan Chrome de Scorebord-app niet installeren. Een tablet aan het bord heeft de beheerapp niet nodig:
        </p>
        <Stappen />
        <p className="mt-2 text-gedempt">Koppelen en scoren kan ook gewoon hier; alleen het eigen Scorebord-icoon ontbreekt dan.</p>
      </div>
    );
  }
  return (
    <div className="mt-6 text-sm text-gedempt" data-scorebord-installeren="tip">
      <p>Tip: zet het scorebord als app op deze tablet. Chrome: <b className="text-tekst">⋮ → App installeren</b>. Safari: <b className="text-tekst">Deel → Zet op beginscherm</b>.</p>
      {!app.ios && (
        <p className="mt-1">Zegt Chrome dat de app al geïnstalleerd is, of staat er &quot;Openen in Flightboard&quot;? Verwijder dan eerst de Flightboard-beheerapp van deze tablet.</p>
      )}
    </div>
  );
}
