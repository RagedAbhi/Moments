// Spec 0023. The audit log kinds and limits. No `server-only` here: the models and tests read them too.

import type { AdminEventKind } from "./admin-rules";

export const AUDIT_KEY_VERSION = 1;
export const AUDIT_ZERO_HASH = "0".repeat(64);
export const AUDIT_DETAIL_MAX = 300;
export const AUDIT_REASON_MAX = 500;
export const AUDIT_NAME_MAX = 64;
/** How many times a write that lost the race on `seq` tries again (AC-3). */
export const AUDIT_MAX_TRIES = 20;
/** The audit page shows this many lines at a time (AC-10). */
export const AUDIT_PAGE_SIZE = 50;
/** The check reads this many lines at a time (AC-4). */
export const AUDIT_CHECK_BATCH = 1000;
/** The log is kept this long; an anchor may only stand for lines at least this old (AC-12). */
export const AUDIT_KEEP_MS = 365 * 24 * 60 * 60 * 1000;

export const AUDIT_ACTOR_KINDS = ["user", "admin", "system"] as const;
export type AuditActorKind = (typeof AUDIT_ACTOR_KINDS)[number];

export const AUDIT_TARGET_KINDS = ["moment", "echo", "keepsake", "account", "session", "device", "audit", "request"] as const;
export type AuditTargetKind = (typeof AUDIT_TARGET_KINDS)[number];

const ADMIN_SIGN_IN_KINDS = [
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
] as const satisfies readonly AdminEventKind[];

export const AUDIT_KINDS = [
  "user.sign_in",
  "user.sign_in_failed",
  "user.sign_out",
  "content.deleted",
  "account.deleted",
  "account.restored",
  "item.restored",
  "retention.extended",
  "admin.viewed",
  ...ADMIN_SIGN_IN_KINDS.map((kind) => `admin.${kind}` as `admin.${(typeof ADMIN_SIGN_IN_KINDS)[number]}`),
  "audit.checked",
  "action.failed",
  // Spec 0025 (feature 34).
  "request.recorded",
  "request.noted",
  "request.closed",
  "hold.placed",
  "hold.released",
  "export.made",
  // Spec 0026 (feature 35).
  "purge.done",
  "purge.run",
  "purge.failed",
] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

/** The audit kind for an admin sign in event of spec 0022. */
export const adminAuditKind = (kind: AdminEventKind): AuditKind => `admin.${kind}` as AuditKind;

export const isAuditKind = (value: string): value is AuditKind => (AUDIT_KINDS as readonly string[]).includes(value);
