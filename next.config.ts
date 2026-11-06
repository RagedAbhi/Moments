import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // Link pages carry a secret in the address: never send it on as a referrer, never store the page (spec 0003).
    const linkHeaders = [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "no-store" },
    ];
    return [
      { source: "/reset/:token*", headers: linkHeaders },
      { source: "/verify-email/:token*", headers: linkHeaders },
    ];
  },
};

export default nextConfig;
