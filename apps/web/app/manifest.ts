import type { MetadataRoute } from "next";

// Installeerbaar als app (tablet aan de wedstrijdtafel): start op het dashboard, schermvullend.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Darttoernooi",
    short_name: "Darttoernooi",
    description: "Darttoernooien organiseren: inschrijven, poules, knock-out en publieksscherm. De wedstrijdtafel werkt ook zonder internet.",
    lang: "nl",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0e141b",
    theme_color: "#0e141b",
    icons: [
      { src: "/icoon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icoon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icoon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
