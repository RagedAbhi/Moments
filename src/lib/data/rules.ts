// Shared rules for the data layer. Pure functions, no database, safe to unit test.

export const LIMITS = {
  usernameMin: 3,
  usernameMax: 24,
  displayNameMax: 40,
  passwordMin: 8,
  passwordMax: 128,
  titleMax: 120,
  storyMax: 5000,
  placeMax: 120,
  echoTextMax: 2000,
  captionMax: 200,
  companionsMax: 30,
  mentionsMax: 10,
  /** Echoes one Moment can hold (spec 0009 AC-12). Counted before the insert, so a race can pass it by a few. */
  echoesPerMomentMax: 100,
  momentKeepsakesMax: 15,
  echoKeepsakesMax: 5,
  yearMin: 1850,
  yearMax: 2100,
  hearthPageSize: 20,
  /** Posts per feed page (spec 0010 AC-2, AC-17). */
  feedPageSize: 10,
  /** Echoes shown under a post in the feed (spec 0010 AC-11). */
  feedEchoPreview: 2,
  inboxPageSize: 20,
  markReadMax: 100,
  lifelineMax: 1000,
  keepsakeBytesMax: 5 * 1024 * 1024,
  keepsakeSideMax: 10_000,
} as const;

/** Circle search: at least this many characters, at most this many results (spec 0016 AC-8). */
export const SEARCH = { minChars: 2, maxResults: 8 } as const;

export const THROTTLE = {
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
  /** Verify mails per person per window (spec 0003). Counted on every request, not only failures. */
  verifyMailsMax: 3,
  /** Reset requests per IP address per window (spec 0003). */
  resetRequestsMax: 5,
  /** New verification links requested per IP address per window (spec 0017 AC-6, AC-7). */
  resendIpMax: 5,
  /** Sign ups per IP address per hour (spec 0003 AC-2). */
  signupsMax: 5,
  signupWindowMs: 60 * 60 * 1000,
  /** Username lookups per person per window (spec 0005 AC-2). */
  lookupsMax: 30,
  /** Circle searches per person per window, counted on every request (spec 0016 AC-9). */
  searchesMax: 150,
  /** New friend requests per person per window (spec 0005 AC-3). */
  friendRequestsMax: 10,
  /** Upload links per person per window (spec 0006 AC-10). */
  uploadSignsMax: 60,
  /** Echoes one person can add per window (spec 0009 AC-13). */
  echoesMax: 20,
  /** Like or unlike requests one person can make per window (spec 0010 AC-10). */
  likesMax: 60,
} as const;

/** How long each kind of link lives (spec 0003, AC-8, AC-9) and how long short lived rows are kept. */
/** Open invite links one person may hold at once (spec 0005 AC-6). */
export const INVITE_OPEN_MAX = 5;

export const LIFETIME = {
  verifyTokenMs: 24 * 60 * 60 * 1000,
  resetTokenMs: 60 * 60 * 1000,
  /** An account whose email is never confirmed is deleted this long after sign up (spec 0017 AC-9). */
  pendingAccountMs: 7 * 24 * 60 * 60 * 1000,
  inviteMs: 7 * 24 * 60 * 60 * 1000,
  /** An expired invite row stays this long so the page can still say "expired" (0002 AC-11). */
  inviteGraceSeconds: 30 * 24 * 60 * 60,
  /** AC-12 */
  notificationSeconds: 90 * 24 * 60 * 60,
} as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254;

/** Lowercase and trim. Does not check the format. */
export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

/** At most 254 characters and a basic shape. Expects an already normalized address. */
export function isValidEmail(normalized: string): boolean {
  return normalized.length <= EMAIL_MAX && EMAIL_PATTERN.test(normalized);
}

/**
 * Spec 0017: the address with the middle hidden, for a screen shown only after the right password.
 * Keeps the first character of the name and the whole domain: `abhi@gmail.com` becomes `a***@gmail.com`.
 */
export function maskEmail(address: string): string {
  const at = address.lastIndexOf("@");
  if (at < 1) return "***";
  return `${address[0]}***${address.slice(at)}`;
}

export const USERNAME_PATTERN = /^[a-z0-9_]+$/;

/** Lowercase and trim. Does not check the format. */
export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

/** AC-1: 3 to 24 characters from a-z, 0-9 and _. Expects an already normalized name. */
export function isValidUsername(normalized: string): boolean {
  return (
    normalized.length >= LIMITS.usernameMin &&
    normalized.length <= LIMITS.usernameMax &&
    USERNAME_PATTERN.test(normalized)
  );
}

export function isValidDisplayName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= LIMITS.displayNameMax;
}

/** 8 to 128 characters, no composition rules. */
export function isValidPassword(password: string): boolean {
  return password.length >= LIMITS.passwordMin && password.length <= LIMITS.passwordMax;
}

export type ParsedEventDate = {
  /** The date exactly as given, e.g. `1998`, `1998-06` or `1998-06-15`. */
  eventDate: string;
  /** First day of the period, UTC. Stored so it can be indexed (AC-9). */
  eventSortKey: Date;
  year: number;
};

const EVENT_DATE_PATTERN = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/**
 * AC-3: parse `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, check it is a real calendar date
 * in 1850 to 2100, and derive the sort key. Returns null when the date is not valid.
 */
export function parseEventDate(input: string): ParsedEventDate | null {
  const match = EVENT_DATE_PATTERN.exec(input);
  if (!match) return null;

  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : 1;
  const day = match[3] ? Number(match[3]) : 1;

  if (year < LIMITS.yearMin || year > LIMITS.yearMax) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;

  return { eventDate: input, eventSortKey: new Date(Date.UTC(year, month - 1, day)), year };
}

/** The sort key always equals the value derived from `eventDate` (key invariant). */
export function eventSortKeyFor(eventDate: string): Date {
  const parsed = parseEventDate(eventDate);
  if (!parsed) throw new Error(`Invalid eventDate: ${eventDate}`);
  return parsed.eventSortKey;
}

function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one. Date.UTC handles leap years.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** The thumbnail twin of a photo key: `.../<uuid>.jpg` becomes `.../<uuid>-thumb.jpg`. */
export function thumbKeyFor(key: string): string {
  return key.replace(/\.jpg$/, "-thumb.jpg");
}

/**
 * AC-17: a Moment's own photo key is exactly `moments/<momentId>/<uuid>.jpg`.
 * Anything under another Moment's id, or with another shape, is refused.
 */
export function isMomentKeepsakeKey(key: string, momentId: string): boolean {
  return new RegExp(`^moments/${momentId}/${UUID}\\.jpg$`).test(key);
}

/** AC-17: an Echo's photo key is exactly `moments/<momentId>/echoes/<echoId>/<uuid>.jpg`. */
export function isEchoKeepsakeKey(key: string, momentId: string, echoId: string): boolean {
  return new RegExp(`^moments/${momentId}/echoes/${echoId}/${UUID}\\.jpg$`).test(key);
}

/** The canonical pair of a friendship: ids sorted ascending, and the key built from them. */
export function friendshipPair(a: string, b: string): { userIds: [string, string]; pairKey: string } {
  const userIds = (a < b ? [a, b] : [b, a]) as [string, string];
  return { userIds, pairKey: userIds.join(":") };
}
