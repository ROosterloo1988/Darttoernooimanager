"use client";
/*
 * De Scorebord-app (bordtablet) installeren, los van de beheer-app.
 * - Chrome/Edge (Android): knop die de installatievraag van de browser opent (beforeinstallprompt, opgevangen in app/bord/layout).
 * - Geopend in de beheer-app (die geldt voor de hele site): uitleg om /bord in Chrome te openen.
 * - Anders (bijv. Safari, of de vraag is eerder weggeklikt): korte tip via het menu van de browser.
 */
import { useEffect, useState } from "react";

type Installatie = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __fbInstallatie?: Installatie | null } }

const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const modus = (m: string) => window.matchMedia(`(display-mode: ${m})`).matches;

export type ScorebordApp = {
  /** de browser kan de app nu installeren */
  kan: boolean;
  /** draait als geïnstalleerde Scorebord-app */
  alsApp: boolean;
  /** geopend binnen de beheer-app (Android/Chrome): daar kan de Scorebord-app niet geïnstalleerd worden */
  inBeheerApp: boolean;
  installeer: () => Promise<void>;
};

export function useScorebordApp(): ScorebordApp {
  const [s, setS] = useState({ kan: false, alsApp: false, inBeheerApp: false });
  useEffect(() => {
    const bijwerken = () => {
      const fullscreen = modus("fullscreen"), standalone = modus("standalone");
      setS({
        kan: !!window.__fbInstallatie,
        // de Scorebord-app opent schermvullend; op iPad/iPhone is elke beginscherm-app "standalone"
        alsApp: fullscreen || (standalone && ios()),
        inBeheerApp: standalone && !fullscreen && !ios(),
      });
    };
    bijwerken();
    window.addEventListener("fb-installatie", bijwerken);
    return () => window.removeEventListener("fb-installatie", bijwerken);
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
  if (app.inBeheerApp) {
    return (
      <div className="mt-6 rounded-2xl bg-let-op/10 p-4 text-left text-sm ring-1 ring-let-op/30" data-scorebord-installeren="beheer-app">
        <p><b>Je bent nu in de Flightboard-beheerapp.</b> Wil je op deze tablet een aparte Scorebord-app?</p>
        <p className="mt-1 text-gedempt">Open <b className="text-tekst">{typeof location !== "undefined" ? location.host : ""}/bord</b> in Chrome (niet in de app) en tik op <b className="text-tekst">Installeren</b>, of kies in het menu <b className="text-tekst">⋮ → App installeren</b>.</p>
      </div>
    );
  }
  return (
    <p className="mt-6 text-sm text-gedempt" data-scorebord-installeren="tip">
      Tip: zet het scorebord als app op deze tablet. Chrome: <b className="text-tekst">⋮ → App installeren</b>. Safari: <b className="text-tekst">Deel → Zet op beginscherm</b>.
    </p>
  );
}
