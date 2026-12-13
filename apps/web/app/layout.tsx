import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Darttoernooi", template: "%s · Darttoernooi" },
  description: "Darttoernooien organiseren: inschrijven, poules, knock-out en publieksscherm.",
};

export const viewport: Viewport = { themeColor: "#0e141b", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
