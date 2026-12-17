import { MERK_OMSCHRIJVING } from "@/lib/merk";

/* Aparte app voor de tablet aan het bord: start op /bord, liggend en schermvullend. */
export function GET() {
  return Response.json(
    {
      name: "Flightboard – bordtablet",
      description: MERK_OMSCHRIJVING,
      short_name: "Bordtablet",
      lang: "nl",
      start_url: "/bord",
      scope: "/bord",
      display: "fullscreen",
      orientation: "portrait",
      background_color: "#07090d",
      theme_color: "#07090d",
      icons: [
        { src: "/icoon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icoon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icoon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
