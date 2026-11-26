import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Lets a phone on the home network open the dev server at this address (it also needs the dev server to listen on the network).
  allowedDevOrigins: ["192.168.1.4"],
  cacheComponents: true,
  // Temporary: Next 16.4 strict route matching drops every page outside (app) because of the @modal slot in (app).
  // Remove once the slot is restructured so the check passes.
  deprecated: { looseRouteMatching: true },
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
