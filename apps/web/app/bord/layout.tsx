import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Bordtablet",
  manifest: "/bord/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Bordtablet", statusBarStyle: "black-translucent" },
};
// geen zoomen met twee vingers: op een tablet aan het bord wordt veel getikt
export const viewport: Viewport = { themeColor: "#0e141b", width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false };

export default function BordLayout({ children }: LayoutProps<"/bord">) {
  return children;
}
