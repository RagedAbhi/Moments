import { createHmac } from "node:crypto";

// Spec 0022 AC-1, AC-10, AC-11. Shared by the proxy and the admin Server Actions. No `server-only` here: the proxy
// imports it. The marker is a keyed value only the proxy can make, so a request cannot fake "I came through /admin".

export const ADMIN_COOKIE = "moments_admin";
export const ADMIN_STEP_COOKIE = "moments_admin_step";
export const ADMIN_DEVICE_COOKIE = "moments_admin_device";
export const ADMIN_MARKER_HEADER = "x-moments-admin-gate";

export function adminMarker(): string {
  const secret = process.env.SESSION_SECRET ?? "";
  return createHmac("sha256", secret).update("admin-gate").digest("hex");
}

/** The headers added to every response under /admin (AC-11). */
export const ADMIN_RESPONSE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
  "Referrer-Policy": "no-referrer",
};
