// The `next` value on the sign in page: where to land after signing in (spec 0003, AC-3).
// Only a path inside this site is accepted, so it can never send someone to another site.

const AUTH_PREFIXES = ["/sign-in", "/sign-up", "/forgot-password", "/reset", "/verify-email"];
const BAD_CHARS = /[\u0000-\u001f\u007f\\]/;

export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  // Control characters and backslashes never belong in a path we made.
  if (BAD_CHARS.test(value)) return "/";
  const path = value.split(/[?#]/)[0];
  if (AUTH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return "/";
  return value;
}
