import type { MetadataRoute } from "next";
import { MERK, MERK_OMSCHRIJVING } from "@/lib/merk";

// Installeerbaar als app (tablet aan de wedstrijdtafel): start op het dashboard, schermvullend.
export default function manifest(): MetadataRoute.Manifest {
  return {
    // id gelijk aan de start-URL (zoals het automatisch al was): de beheer-app blijft dezelfde app; de bordtablet heeft id "/bord"
    id: "/dashboard",
    name: MERK.naam,
    short_name: MERK.naam,
    description: MERK_OMSCHRIJVING,
    lang: "nl",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#07090d",
    theme_color: "#07090d",
    icons: [
      { src: "/icoon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icoon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icoon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
