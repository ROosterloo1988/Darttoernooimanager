import { MERK_OMSCHRIJVING } from "@/lib/merk";
import { siteUrl } from "@/lib/veilig";

/*
 * Aparte app voor de tablet aan het bord: "Flightboard Scorebord", met een eigen id en een eigen (omgekeerd) icoon,
 * zodat hij naast de beheer-app te installeren is en op de tablet herkenbaar is. Het id is gelijk aan de start-URL,
 * zoals het vóór fase 15 automatisch was: al geïnstalleerde bordtablets blijven dezelfde app.
 */
export function GET() {
  return Response.json(
    {
      id: "/bord",
      name: "Flightboard Scorebord",
      description: MERK_OMSCHRIJVING,
      short_name: "Scorebord",
      // Op Android kan de Scorebord-app niet naast de beheer-app (die de hele site omvat). Met deze verwijzing kan
      // de bordpagina via navigator.getInstalledRelatedApps() zien of de beheer-app op de tablet staat, en dat uitleggen.
      related_applications: [{ platform: "webapp", url: `${siteUrl()}/manifest.webmanifest` }],
      prefer_related_applications: false,
      lang: "nl",
      start_url: "/bord",
      scope: "/bord",
      display: "fullscreen",
      orientation: "portrait",
      background_color: "#07090d",
      theme_color: "#07090d",
      icons: [
        { src: "/scorebord-192.png", sizes: "192x192", type: "image/png" },
        { src: "/scorebord-512.png", sizes: "512x512", type: "image/png" },
        { src: "/scorebord-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
