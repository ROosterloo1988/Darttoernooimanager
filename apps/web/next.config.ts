import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dart/logica"],
  // logo's uploaden (max 2 MB per bestand)
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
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
