// Spec 0026. Limits and words for the daily purge job. No `server-only` here: the models, the admin page and tests
// read them too. These are constants, not environment variables, except the live switch (`purgeIsLive`).

export const PURGE = {
  /** Archive rows (Moments, Echoes, restored copies) one run may erase. Account batches do not count here (AC-5). */
  itemCap: 100,
  /** Accounts one run may erase (AC-5). */
  accountCap: 10,
  /** A `running` record older than this is stale and is replaced (AC-3). */
  staleRunMinutes: 15,
  /** A run stops claiming new work this long after it started, to end inside the 60 second route limit (AC-15). */
  deadlineSeconds: 45,
  /** A restore guard (`restoringAt`) older than this is ignored by the purge (AC-7). */
  restoreGuardMinutes: 15,
  /** One failure mail per this many hours (AC-12). */
  alertEveryHours: 24,
  /** The home notice shows when the last run started longer ago than this (AC-12). */
  missingRunHours: 36,
  /** How many runs the admin page lists (AC-13). */
  runsShown: 14,
  /** Run records erase themselves after this many days. */
  runKeepDays: 400,
} as const;

export const PURGE_RULES = { item: "retention_window", account: "account_window" } as const;

export const PURGE_BEING_ERASED = "This is being erased.";

export const PURGE_STATUSES = ["running", "ok", "partial", "failed"] as const;
export type PurgeStatus = (typeof PURGE_STATUSES)[number];
export const PURGE_MODES = ["dry", "live"] as const;
export type PurgeMode = (typeof PURGE_MODES)[number];

/** AC-2. Only the exact value 1 turns erasing on. */
export const purgeIsLive = (env: Record<string, string | undefined> = process.env): boolean => env.PURGE_LIVE === "1";

export type PurgeCounts = {
  moments: number;
  echoes: number;
  friendships: number;
  accounts: number;
  restoredCopies: number;
  files: number;
  skippedHeld: number;
  notDue: number;
  left: number;
  failed: number;
};

export const emptyCounts = (): PurgeCounts => ({
  moments: 0,
  echoes: 0,
  friendships: 0,
  accounts: 0,
  restoredCopies: 0,
  files: 0,
  skippedHeld: 0,
  notDue: 0,
  left: 0,
  failed: 0,
});
