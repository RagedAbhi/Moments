// Pure helpers for names (spec 0027). No database, safe to unit test.
import { LIMITS, RESERVED_USERNAMES } from "./rules";

export const FULL_NAME_MAX = 60;

/** 1 to 60 characters after trimming, no control characters. */
export function isValidFullName(name: string): boolean {
  const trimmed = name.trim();
  return (
    trimmed.length >= 1 &&
    trimmed.length <= FULL_NAME_MAX &&
    !/[\u0000-\u001f\u007f]/.test(trimmed)
  );
}

/** Accents dropped, lowercase, every run of other characters becomes one `_`, trimmed, cut to 24. May be too short. */
function slug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, LIMITS.usernameMax)
    .replace(/_+$/g, "");
}

/**
 * A username base from a full name (AC-2, AC-4). "Abhilash Khadanga" becomes "abhilash_khadanga". When the full name
 * gives fewer than 3 usable characters, the display name is tried, then `member`. Always valid.
 */
export function usernameBaseFromName(fullName: string, displayName?: string): string {
  for (const name of [fullName, displayName ?? ""]) {
    const base = slug(name);
    if (base.length >= LIMITS.usernameMin) return base;
  }
  return "member";
}

/** The base, then the base with a number added, kept inside the length limit. `attempt` 0 is the base itself. */
export function usernameCandidate(base: string, attempt: number): string {
  if (attempt === 0) return base;
  const suffix = String(attempt < 5 ? attempt + 1 : Math.floor(Math.random() * 9000) + 1000);
  return base.slice(0, LIMITS.usernameMax - suffix.length).replace(/_+$/g, "") + suffix;
}

/** True for a name that looks official. A generated username must not be one (AC-3). */
export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username);
}
