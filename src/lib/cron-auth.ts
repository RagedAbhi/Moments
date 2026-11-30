import { createHash, timingSafeEqual } from "node:crypto";

// Spec 0026 AC-1. The bearer secret that Vercel Cron sends. Compared as SHA-256 digests in constant time, so the length
// of the secret never shows. With no secret set nothing is allowed, so the route is never open.

export type CronAuth = "ok" | "no_secret" | "denied";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function checkCronAuth(
  header: string | null,
  secret: string | undefined,
): CronAuth {
  if (!secret) return "no_secret";
  const match = /^Bearer (.+)$/.exec(header ?? "");
  if (!match) return "denied";
  return timingSafeEqual(digest(match[1]!), digest(secret)) ? "ok" : "denied";
}
