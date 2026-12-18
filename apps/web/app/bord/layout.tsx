import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Scorebord",
  manifest: "/bord/manifest.webmanifest",
  robots: { index: false, follow: false },
  icons: { icon: "/merk/flightboard-scorebord.svg", apple: "/scorebord-180.png" },
  appleWebApp: { capable: true, title: "Scorebord", statusBarStyle: "black-translucent" },
};
// geen zoomen met twee vingers: op een tablet aan het bord wordt veel getikt
export const viewport: Viewport = { themeColor: "#07090d", width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false };

// Chrome biedt de installatie aan via "beforeinstallprompt". Dat kan al gebeuren voordat React klaar is: vang het
// daarom direct op, zodat de knop "Scorebord-app installeren" hem later kan gebruiken.
const vangInstallatie = `addEventListener("beforeinstallprompt",function(e){window.__fbInstallatie=e;dispatchEvent(new Event("fb-installatie"))});addEventListener("appinstalled",function(){window.__fbInstallatie=null;dispatchEvent(new Event("fb-installatie"))});`;

export default function BordLayout({ children }: LayoutProps<"/bord">) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: vangInstallatie }} />
      {children}
    </>
  );
}
