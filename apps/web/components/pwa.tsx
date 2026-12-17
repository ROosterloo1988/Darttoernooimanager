"use client";
/*
 * Progressive web app: service worker registreren (alleen in productie) en na elke paginawissel de
 * geladen scripts en de huidige wedstrijdtafel laten bewaren, zodat die ook zonder internet opent.
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const actief = () => process.env.NODE_ENV === "production" && typeof navigator !== "undefined" && "serviceWorker" in navigator;

export function Pwa() {
  const pad = usePathname();
  useEffect(() => {
    if (actief()) navigator.serviceWorker.register("/sw.js").catch(() => { /* niet ondersteund */ });
  }, []);
  useEffect(() => {
    if (!actief() || !navigator.onLine) return;
    const t = setTimeout(async () => {
      const reg = await navigator.serviceWorker.ready;
      const statisch = performance.getEntriesByType("resource").map((e) => e.name).filter((u) => u.startsWith(location.origin + "/_next/static/"));
      reg.active?.postMessage({ type: "bewaar", statisch, pagina: location.href });
    }, 1500);
    return () => clearTimeout(t);
  }, [pad]);
  return null;
}

/**
 * Na uitloggen (inlogpagina): bewaarde pagina's en toernooistanden van dit apparaat wissen.
 * Wijzigingen die nog niet opgeslagen konden worden blijven bewaard tot iemand met toegang
 * de wedstrijdtafel weer opent.
 */
export function OfflineWissen() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: "wissen" })).catch(() => {});
    if ("caches" in window) caches.keys().then((ks) => ks.filter((k) => k.startsWith("dt-paginas-")).forEach((k) => caches.delete(k))).catch(() => {});
    try {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith("wedstrijdtafel.")) continue;
        if (k.endsWith(".offline")) {
          const b = JSON.parse(localStorage.getItem(k) || "null");
          if (b?.stappen?.length) continue;
        }
        localStorage.removeItem(k);
      }
    } catch { /* niets */ }
  }, []);
  return null;
}
