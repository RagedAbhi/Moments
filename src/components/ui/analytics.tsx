"use client";

import { Analytics as VercelAnalytics } from "@vercel/analytics/next";

/** Spec 0022 AC-11: no address under /admin is sent to Vercel Analytics, so the private door never reaches a third party. */
export function Analytics() {
  return (
    <VercelAnalytics
      beforeSend={(event) => {
        try {
          return new URL(event.url, "http://x").pathname.startsWith("/admin") ? null : event;
        } catch {
          return event;
        }
      }}
    />
  );
}
