import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dart/logica"],
  // logo's uploaden (max 2 MB per bestand)
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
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
