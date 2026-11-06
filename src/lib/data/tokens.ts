import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** 32 random bytes, base64url. The raw value goes in the link; only its hash is stored. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA 256 of the raw token, hex. Tokens are long and random, so a plain hash is enough. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Junk or oversized input is refused before it reaches the database. */
export function looksLikeToken(raw: unknown): raw is string {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(raw);
}
