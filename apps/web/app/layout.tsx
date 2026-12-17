import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Pwa } from "@/components/pwa";
import { MERK, MERK_OMSCHRIJVING } from "@/lib/merk";
import { siteUrl } from "@/lib/veilig";

const ogAfbeelding = { url: "/merk/flightboard-logo-donker.png", width: 1200, height: 630, alt: `${MERK.naam} – ${MERK.tagline}` };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${MERK.naam} – ${MERK.tagline}`, template: `%s · ${MERK.naam}` },
  description: MERK_OMSCHRIJVING,
  applicationName: MERK.naam,
  icons: { icon: "/icoon.svg", apple: "/icoon-180.png" },
  appleWebApp: { capable: true, title: MERK.naam, statusBarStyle: "black-translucent" },
  openGraph: { type: "website", locale: "nl_NL", siteName: MERK.naam, title: `${MERK.naam} – ${MERK.tagline}`, description: MERK_OMSCHRIJVING, images: [ogAfbeelding] },
  twitter: { card: "summary_large_image", title: `${MERK.naam} – ${MERK.tagline}`, description: MERK_OMSCHRIJVING, images: [ogAfbeelding.url] },
};

export const viewport: Viewport = { themeColor: "#07090d", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}<Pwa /></body>
    </html>
  );
}
