// Spec 0025. Limits and shape checks for authority requests and legal holds. No `server-only` here: the models and
// tests read them too. These are constants, not environment variables.

export const HOLD_RELEASE_GRACE_DAYS = 30;
/** Placing a hold raises a purge date to at least this many days from now (AC-3). Same length as the release grace. */
export const HOLD_PLACE_MIN_DAYS = 30;
export const EXTEND_MAX_YEARS = 5;
export const HOLDS_PER_REQUEST_MAX = 100;
export const NOTES_PER_REQUEST_MAX = 50;
export const EXPORT_MAX_BYTES = 3 * 1024 * 1024;
export const EXPORT_AUDIT_LINES_MAX = 1000;
export const REQUESTS_PAGE_SIZE = 25;

export const REQUEST_LIMITS = {
  referenceMax: 80,
  authorityMax: 200,
  summaryMax: 1000,
  noteMax: 1000,
  reasonMax: 500,
  searchMax: 64,
} as const;

export const REQUEST_STATUSES = ["open", "closed"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const parseRequestStatus = (value: unknown): "all" | RequestStatus =>
  value === "open" || value === "closed" ? value : "all";

export const HOLD_TARGET_KINDS = ["moment", "echo", "account"] as const;
export type HoldTargetKind = (typeof HOLD_TARGET_KINDS)[number];
export const isHoldTargetKind = (value: unknown): value is HoldTargetKind =>
  typeof value === "string" && (HOLD_TARGET_KINDS as readonly string[]).includes(value);

const DAY_MS = 24 * 60 * 60 * 1000;

/** The later of two dates, plus `days`: used for "now plus 30 days". */
export const plusDays = (from: Date, days: number): Date => new Date(from.getTime() + days * DAY_MS);

/** A text field trimmed and checked for 1 to `max` characters. Returns null when it is not valid. */
export function checkedText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= max ? trimmed : null;
}

/** AC-1. A day typed as YYYY-MM-DD, as 00:00 UTC. Null when it is not a real day. */
export function parseUtcDay(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value.trim() ? date : null;
}

/** 00:00 UTC of the day `date` falls on. */
export const startOfUtcDay = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** Plain words for the audit and the screens. */
export const HOLD_KIND_WORDS: Record<HoldTargetKind, string> = {
  moment: "Moment",
  echo: "Echo",
  account: "Account",
};
