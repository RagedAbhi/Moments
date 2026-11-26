// Spec 0022. Limits and shape checks for admin sign in. No `server-only` here: the proxy and the models read them too.

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export const ADMIN = {
  /** Admin passwords are longer than user passwords (AC-2). The top end is the user maximum (128). */
  passwordMin: 14,
  passwordMax: 128,
  /** A session ends after this long without use (AC-5). */
  sessionIdleMs: 30 * MINUTE,
  /** An ended session row is kept this long so `idle_end` can be recorded once, then the TTL index sweeps it. */
  sessionKeepSeconds: 24 * 60 * 60,
  /** `lastSeenAt` moves forward only when older than this, so a page view is not a write. */
  touchAfterMs: 60 * 1000,
  /** A remembered device skips the code for this long, fixed, never renewed (AC-6). */
  deviceMs: 30 * DAY,
  /** A code works for this long, once (AC-4). */
  codeMs: 10 * MINUTE,
  /** Wrong tries that kill a code. */
  codeWrongMax: 5,
  /** Codes that can be sent per throttle window. */
  codesMax: 3,
  /** Wrong password tries per username key per throttle window (15 minutes). */
  userTriesMax: 10,
  /** Wrong password tries per network address, and per remembered device, per throttle window. */
  ipTriesMax: 5,
  /** Wrong codes per admin per day (AC-4). */
  codeWrongDailyMax: 20,
  userAgentMax: 200,
  /** Spec 0024 AC-9. An admin photo link works this long; a page refresh makes a new one. */
  photoLinkSeconds: 15 * 60,
  /** Spec 0024 AC-2. "Close to purge" looks this many days ahead. */
  purgeSoonDays: 30,
  /** Spec 0024 AC-3 to AC-5. Rows on one console list page. */
  consolePageSize: 25,
  /** Spec 0024 AC-16. Search text is cut here. */
  searchMax: 64,
} as const;

/** Spec 0024 AC-10. Why an admin deleted something. Stored on the archive row and named in the audit line. */
export const ADMIN_REASON_TYPES = ["reported", "unsafe", "legal_request", "spam", "other"] as const;
export type AdminReasonType = (typeof ADMIN_REASON_TYPES)[number];
export const isAdminReasonType = (value: unknown): value is AdminReasonType =>
  typeof value === "string" && (ADMIN_REASON_TYPES as readonly string[]).includes(value);

/** Spec 0024 AC-4, AC-12. Plain words for each type and for each archive reason. */
export const ADMIN_REASON_TYPE_WORDS: Record<AdminReasonType, string> = {
  reported: "Reported",
  unsafe: "Illegal or unsafe",
  legal_request: "Legal request",
  spam: "Spam",
  other: "Other",
};
export const DELETED_REASON_WORDS: Record<string, string> = {
  author_delete: "Deleted by its author",
  moment_author_removed_echo: "Removed by the Moment's author",
  account_deleted: "Account deleted",
  admin: "Removed by an admin",
};

export const ADMIN_EVENT_KINDS = [
  "password_ok",
  "password_wrong",
  "locked",
  "code_sent",
  "code_failed",
  "code_wrong",
  "code_ok",
  "sign_in",
  "sign_out",
  "idle_end",
  "device_trusted",
  "device_used",
  "device_forgotten",
  "admin_created",
  "password_changed",
  "admin_unlocked",
] as const;
export type AdminEventKind = (typeof ADMIN_EVENT_KINDS)[number];

/** AC-2: 14 to 128 characters. */
export function isValidAdminPassword(password: string): boolean {
  return (
    password.length >= ADMIN.passwordMin && password.length <= ADMIN.passwordMax
  );
}

export const clipUserAgent = (userAgent: string | null | undefined): string =>
  (userAgent ?? "").slice(0, ADMIN.userAgentMax);

/** The throttle keys. Never the typed text: the username goes in as a hash (AC-8). */
export const ADMIN_KEY_PREFIX = "admin:";
