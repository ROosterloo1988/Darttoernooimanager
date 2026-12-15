import path from "node:path";
import type { NextConfig } from "next";

// Achter een reverse proxy: formulieren (server actions) van het eigen openbare adres altijd toestaan,
// ook als de proxy de Host-header zonder poort doorgeeft
const eigenHost = (() => { try { return new URL(process.env.NEXT_PUBLIC_SITE_URL || "").host; } catch { return ""; } })();

const nextConfig: NextConfig = {
  // Docker: zelfstandige server (alleen de benodigde bestanden), vanaf de root van de monorepo
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@dart/logica"],
  // logo's uploaden (max 2 MB per bestand)
  experimental: { serverActions: { bodySizeLimit: "3mb", ...(eigenHost ? { allowedOrigins: [eigenHost] } : {}) } },
  // service worker: altijd de nieuwste versie ophalen
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
