import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dart/logica"],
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
