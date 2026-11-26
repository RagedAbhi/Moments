import "server-only";
import { createHmac } from "node:crypto";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Admin } from "@/models/admin";
import { AdminEvent } from "@/models/admin-event";
import { AuditAnchor } from "@/models/audit-anchor";
import { AuditEvent } from "@/models/audit-event";
import { User } from "@/models/user";
import type { AdminEventKind } from "./admin-rules";
import {
  adminAuditKind,
  AUDIT_CHECK_BATCH,
  AUDIT_DETAIL_MAX,
  AUDIT_KEEP_MS,
  AUDIT_KEY_VERSION,
  AUDIT_MAX_TRIES,
  AUDIT_NAME_MAX,
  AUDIT_PAGE_SIZE,
  AUDIT_REASON_MAX,
  AUDIT_ZERO_HASH,
  isAuditKind,
  type AuditActorKind,
  type AuditKind,
  type AuditTargetKind,
} from "./audit-rules";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { normalizeUsername } from "./rules";

// Spec 0023. The audit log: one chain of lines, each holding the hash of the one before it (HMAC, key AUDIT_SECRET).
// `recordAudit` is the only writer and it only inserts. Lines hold ids, kind names and the admin's own reason, never
// content, never a typed username, never a secret. This file must not import retention.ts or admin-auth.ts (they import it).

export type AuditActor = { kind: AuditActorKind; id?: Types.ObjectId | string | null };
export type AuditTarget = { kind: AuditTargetKind; id?: Types.ObjectId | string | null };

export type AuditInput = {
  actor: AuditActor;
  kind: AuditKind;
  target?: AuditTarget;
  subjectIds?: Array<Types.ObjectId | string | null | undefined>;
  reason?: string;
  detail?: string;
  /** Sign in lines only. */
  ip?: string;
  userAgent?: string;
  /** The AdminEvent this line mirrors or copies. */
  sourceId?: Types.ObjectId | string;
  /** The backfill only. Defaults to the server clock. */
  at?: Date;
};

function auditSecret(): string {
  const secret = process.env.AUDIT_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUDIT_SECRET must be at least 32 characters. See .env.example.");
  return secret;
}

/** The values a hash is made from, as stored: ids as hex text, `at` as milliseconds, an empty value as null. */
type HashFields = {
  v: number;
  seq: number;
  at: number;
  actorKind: string;
  actorId: string | null;
  actorName: string | null;
  kind: string;
  targetKind: string | null;
  targetId: string | null;
  subjectIds: string[];
  reason: string | null;
  detail: string | null;
  ip: string | null;
  userAgent: string | null;
  sourceId: string | null;
  prevHash: string;
};

export function computeAuditHash(f: HashFields): string {
  const canonical = JSON.stringify([
    f.v,
    f.seq,
    f.at,
    f.actorKind,
    f.actorId,
    f.actorName,
    f.kind,
    f.targetKind,
    f.targetId,
    f.subjectIds,
    f.reason,
    f.detail,
    f.ip,
    f.userAgent,
    f.sourceId,
    f.prevHash,
  ]);
  return createHmac("sha256", auditSecret()).update(canonical).digest("hex");
}

/** AC-12. The signature of an anchor row. */
export function computeAnchorMac(seq: number, hash: string, at: Date): string {
  return createHmac("sha256", auditSecret()).update(`anchor:${seq}:${hash}:${at.getTime()}`).digest("hex");
}

const text = (value: string | null | undefined): string | null => (value ? value : null);
const hex = (id: Types.ObjectId | string | null | undefined): string | null => (id ? id.toString() : null);

function clipDetail(detail: string | undefined): string | null {
  const trimmed = (detail ?? "").trim();
  return trimmed ? trimmed.slice(0, AUDIT_DETAIL_MAX) : null;
}

/** AC-6. The admin's own words, 1 to 500 characters. */
export function requireReason(reason: unknown): string {
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (trimmed.length < 1 || trimmed.length > AUDIT_REASON_MAX) {
    throw new DataError("INVALID_INPUT", "A reason of 1 to 500 characters is required.");
  }
  return trimmed;
}

async function actorName(actor: AuditActor): Promise<string | null> {
  if (!actor.id || actor.kind === "system") return null;
  if (!Types.ObjectId.isValid(actor.id.toString())) return null;
  const id = new Types.ObjectId(actor.id.toString());
  if (actor.kind === "admin") {
    const admin = await Admin.findById(id, { username: 1 }).lean();
    return admin ? admin.username.slice(0, AUDIT_NAME_MAX) : null;
  }
  // deleted:ok the log names who acted, including an account that is deleted now
  const user = await User.findById(id, { username: 1 }).lean();
  return user ? user.username.slice(0, AUDIT_NAME_MAX) : null;
}

const isDuplicateKey = (error: unknown): error is { code: number; keyPattern?: Record<string, unknown> } =>
  typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function chainHead(): Promise<{ seq: number; hash: string }> {
  const head = await AuditEvent.findOne({}, { seq: 1, hash: 1 }).sort({ seq: -1 }).lean();
  if (head) return { seq: head.seq, hash: head.hash };
  const anchor = await AuditAnchor.findOne({ key: "anchor" }).lean();
  return anchor ? { seq: anchor.seq, hash: anchor.hash } : { seq: 0, hash: AUDIT_ZERO_HASH };
}

/**
 * AC-1 to AC-3. Writes the next line. Throws `AUDIT_FAILED` when it cannot (a missing key is a plain error). A write that
 * loses the race on `seq` waits a little, reads the newest line again, rebuilds with a fresh `at`, and tries again.
 * Returns the number of the line (for a mirrored event that was already copied, the number of the existing line).
 */
export async function recordAudit(input: AuditInput): Promise<{ seq: number }> {
  auditSecret();
  await connectDb();

  const name = await actorName(input.actor);
  const subjects = [...new Set((input.subjectIds ?? []).map(hex).filter((s): s is string => s !== null))].sort();
  const base = {
    actorKind: input.actor.kind,
    actorId: hex(input.actor.id),
    actorName: name,
    kind: input.kind,
    targetKind: input.target?.kind ?? null,
    targetId: hex(input.target?.id),
    subjectIds: subjects,
    reason: text(input.reason?.trim()),
    detail: clipDetail(input.detail),
    ip: text(input.ip),
    userAgent: text(input.userAgent),
    sourceId: hex(input.sourceId),
  };

  for (let attempt = 0; attempt < AUDIT_MAX_TRIES; attempt += 1) {
    const head = await chainHead();
    const seq = head.seq + 1;
    const at = new Date((input.at ?? new Date()).getTime());
    const hash = computeAuditHash({ v: AUDIT_KEY_VERSION, seq, at: at.getTime(), ...base, prevHash: head.hash });
    try {
      await AuditEvent.create({
        seq,
        v: AUDIT_KEY_VERSION,
        at,
        actor: {
          kind: base.actorKind,
          ...(base.actorId ? { id: new Types.ObjectId(base.actorId) } : {}),
          ...(base.actorName ? { name: base.actorName } : {}),
        },
        kind: base.kind,
        target: {
          ...(base.targetKind ? { kind: base.targetKind } : {}),
          ...(base.targetId ? { id: new Types.ObjectId(base.targetId) } : {}),
        },
        subjectIds: subjects.map((s) => new Types.ObjectId(s)),
        ...(base.reason ? { reason: base.reason } : {}),
        ...(base.detail ? { detail: base.detail } : {}),
        ...(base.ip ? { ip: base.ip } : {}),
        ...(base.userAgent ? { userAgent: base.userAgent } : {}),
        ...(base.sourceId ? { sourceId: new Types.ObjectId(base.sourceId) } : {}),
        prevHash: head.hash,
        hash,
      });
      return { seq };
    } catch (error) {
      if (!isDuplicateKey(error)) throw new DataError("AUDIT_FAILED");
      if (error.keyPattern && "sourceId" in error.keyPattern && base.sourceId) {
        const existing = await AuditEvent.findOne({ sourceId: new Types.ObjectId(base.sourceId) }, { seq: 1 }).lean();
        return { seq: existing?.seq ?? 0 };
      }
      await sleep(5 + Math.floor(Math.random() * 46));
    }
  }
  throw new DataError("AUDIT_FAILED");
}

/** Lines that must never block what they describe (sign in, sign out, the admin sign in mirror). */
export async function recordAuditBestEffort(input: AuditInput): Promise<void> {
  try {
    await recordAudit(input);
  } catch (error) {
    // Never a secret or typed text: only the kind and the error code.
    console.error(`[audit] could not write ${input.kind}: ${error instanceof DataError ? error.code : "error"}`);
  }
}

/** Written after a main commit failed, pointing to the "requested" line. Best effort. */
export async function recordActionFailed(
  actor: AuditActor,
  of: number,
  target: AuditTarget | undefined,
  subjectIds: AuditInput["subjectIds"],
): Promise<void> {
  await recordAuditBestEffort({ actor, kind: "action.failed", target, subjectIds, detail: `of=${of}` });
}

/** AC-7. An admin opening one item. Fail closed: no line, no read. Features 33 and 34 call this for photos and exports. */
export async function recordAdminView(
  actor: AuditActor,
  target: AuditTarget,
  subjectIds: AuditInput["subjectIds"],
  detail?: string,
): Promise<void> {
  await recordAudit({ actor, kind: "admin.viewed", target, subjectIds, detail });
}

// -- Admin sign in events (spec 0022) ----------------------------------------------------------------------------

/** AC-9. The audit line for one AdminEvent, used by the live mirror and the backfill. */
export function adminEventToAudit(event: {
  _id: Types.ObjectId;
  at: Date;
  kind: AdminEventKind;
  adminId?: Types.ObjectId | null;
  ip: string;
  userAgent?: string | null;
  detail?: string | null;
}): AuditInput {
  return {
    actor: { kind: "admin", id: event.adminId ?? null },
    kind: adminAuditKind(event.kind),
    target: { kind: event.kind.startsWith("device_") ? "device" : "session" },
    detail: event.detail ?? undefined,
    ip: event.ip,
    userAgent: event.userAgent ?? undefined,
    sourceId: event._id,
    at: event.at,
  };
}

/** AC-9. Copies, in time order, the AdminEvent rows that have no audit line yet. Safe to run again. Returns how many. */
export async function backfillAdminEvents(): Promise<number> {
  await connectDb();
  const done = new Set((await AuditEvent.distinct("sourceId")).map((id) => String(id)));
  const events = await AdminEvent.find({}).sort({ at: 1, _id: 1 }).lean();
  let copied = 0;
  for (const event of events) {
    if (done.has(event._id.toString())) continue;
    await recordAudit(adminEventToAudit(event));
    copied += 1;
  }
  return copied;
}

// -- The chain check ----------------------------------------------------------------------------------------------

export type ChainFailure = "hash_mismatch" | "prev_mismatch" | "gap" | "anchor_mismatch" | "bad_anchor" | "head_lower";
export type ChainResult =
  | { ok: true; checked: number; head: { seq: number; hash: string } | null }
  | { ok: false; at: number; why: ChainFailure; checked: number };

function fieldsOf(line: {
  v: number;
  seq: number;
  at: Date;
  actor?: { kind: string; id?: Types.ObjectId | null; name?: string | null } | null;
  kind: string;
  target?: { kind?: string | null; id?: Types.ObjectId | null } | null;
  subjectIds: Types.ObjectId[];
  reason?: string | null;
  detail?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  sourceId?: Types.ObjectId | null;
  prevHash: string;
}): HashFields {
  return {
    v: line.v,
    seq: line.seq,
    at: line.at.getTime(),
    actorKind: line.actor?.kind ?? "",
    actorId: hex(line.actor?.id),
    actorName: text(line.actor?.name),
    kind: line.kind,
    targetKind: text(line.target?.kind),
    targetId: hex(line.target?.id),
    subjectIds: line.subjectIds.map((id) => id.toString()),
    reason: text(line.reason),
    detail: text(line.detail),
    ip: text(line.ip),
    userAgent: text(line.userAgent),
    sourceId: hex(line.sourceId),
    prevHash: line.prevHash,
  };
}

/**
 * AC-4, AC-12, AC-13. Walks the chain in batches from the anchor (or from 1) and names the first broken number and why.
 * It never compares `at` values between lines. The anchor must carry a good `mac` and stand for lines at least a year old.
 */
export async function verifyAuditChain(): Promise<ChainResult> {
  await connectDb();
  let expectedSeq = 1;
  let expectedPrev = AUDIT_ZERO_HASH;
  let afterSeq = 0;

  const anchor = await AuditAnchor.findOne({ key: "anchor" }).lean();
  if (anchor) {
    if (computeAnchorMac(anchor.seq, anchor.hash, anchor.at) !== anchor.mac) {
      return { ok: false, at: anchor.seq, why: "bad_anchor", checked: 0 };
    }
    if (anchor.at.getTime() > Date.now() - AUDIT_KEEP_MS) {
      return { ok: false, at: anchor.seq, why: "anchor_mismatch", checked: 0 };
    }
    expectedSeq = anchor.seq + 1;
    expectedPrev = anchor.hash;
    afterSeq = anchor.seq;
  }

  let checked = 0;
  let head: { seq: number; hash: string } | null = anchor ? { seq: anchor.seq, hash: anchor.hash } : null;
  for (;;) {
    const batch = await AuditEvent.find({ seq: { $gt: afterSeq } })
      .sort({ seq: 1 })
      .limit(AUDIT_CHECK_BATCH)
      .lean();
    if (batch.length === 0) break;
    for (const line of batch) {
      if (line.seq !== expectedSeq) return { ok: false, at: expectedSeq, why: "gap", checked };
      if (line.prevHash !== expectedPrev) return { ok: false, at: line.seq, why: "prev_mismatch", checked };
      if (computeAuditHash(fieldsOf(line)) !== line.hash) return { ok: false, at: line.seq, why: "hash_mismatch", checked };
      expectedSeq += 1;
      expectedPrev = line.hash;
      checked += 1;
      head = { seq: line.seq, hash: line.hash };
    }
    afterSeq = batch[batch.length - 1].seq;
  }

  // Lines taken off the end: the head must not be lower than the head the last clean check recorded.
  const last = await AuditEvent.findOne({ kind: "audit.checked", detail: /^ok head=\d+/ }, { detail: 1 }).sort({ seq: -1 }).lean();
  const recorded = last?.detail ? Number(/^ok head=(\d+)/.exec(last.detail)?.[1]) : NaN;
  if (Number.isFinite(recorded) && (head?.seq ?? 0) < recorded) {
    return { ok: false, at: head?.seq ?? 0, why: "head_lower", checked };
  }
  return { ok: true, checked, head };
}

/** The newest line's number and hash, for the page and the command. */
export async function auditHead(): Promise<{ seq: number; hash: string } | null> {
  await connectDb();
  const head = await AuditEvent.findOne({}, { seq: 1, hash: 1 }).sort({ seq: -1 }).lean();
  return head ? { seq: head.seq, hash: head.hash } : null;
}

/** The detail text of an `audit.checked` line for a result. */
export function checkDetail(result: ChainResult): string {
  return result.ok
    ? `ok head=${result.head?.seq ?? 0} hash=${(result.head?.hash ?? "").slice(0, 12)}`
    : `broken at=${result.at} why=${result.why}`;
}

/** Runs the check and writes its `audit.checked` line. Used by the Check button and `pnpm audit:verify`. */
export async function runAuditCheck(actor: AuditActor): Promise<ChainResult> {
  const result = await verifyAuditChain();
  await recordAudit({ actor, kind: "audit.checked", target: { kind: "audit" }, detail: checkDetail(result) });
  return result;
}

// -- Search -------------------------------------------------------------------------------------------------------

export type AuditFilter = { person?: string; item?: string; kind?: string; from?: string; to?: string; after?: string };

export type AuditRow = {
  seq: number;
  at: Date;
  actorKind: string;
  actorName: string | null;
  kind: string;
  targetKind: string | null;
  targetId: string | null;
  subjects: string[];
  reason: string | null;
  detail: string | null;
  ip: string | null;
  userAgent: string | null;
};

export type AuditPage = { rows: AuditRow[]; next: number | null; notice: string | null };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const dayStart = (value: string): Date | null => {
  if (!DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
};

/** AC-10. Newest first by `seq`, 50 to a page. An invalid filter gives no rows and a short notice. */
export async function searchAudit(filter: AuditFilter): Promise<AuditPage> {
  await connectDb();
  const none = (notice: string): AuditPage => ({ rows: [], next: null, notice });
  const query: Record<string, unknown> = {};
  const and: Record<string, unknown>[] = [];

  const person = (filter.person ?? "").trim();
  if (person) {
    // deleted:ok the admin looks up a person by username, a deleted account included
    const user = await User.findOne({ username: normalizeUsername(person) }, { _id: 1 }).lean();
    if (!user) return none("No person with that username.");
    and.push({ $or: [{ "actor.id": user._id }, { subjectIds: user._id }] });
  }
  const item = (filter.item ?? "").trim();
  if (item) {
    const id = parseObjectId(item);
    if (!id) return none("That item id is not valid.");
    query["target.id"] = id;
  }
  const kind = (filter.kind ?? "").trim();
  if (kind === "admin.*") query.kind = { $regex: /^admin\./ };
  else if (kind) {
    if (!isAuditKind(kind)) return none("That kind is not valid.");
    query.kind = kind;
  }
  const range: Record<string, Date> = {};
  if (filter.from) {
    const from = dayStart(filter.from);
    if (!from) return none("Dates look like 2026-11-26.");
    range.$gte = from;
  }
  if (filter.to) {
    const to = dayStart(filter.to);
    if (!to) return none("Dates look like 2026-11-26.");
    range.$lt = new Date(to.getTime() + 24 * 60 * 60 * 1000);
  }
  if (Object.keys(range).length > 0) query.at = range;
  if (filter.after) {
    const after = Number(filter.after);
    if (!Number.isInteger(after) || after < 1) return none("That page is not valid.");
    query.seq = { $lt: after };
  }
  if (and.length > 0) query.$and = and;

  const found = await AuditEvent.find(query)
    .sort({ seq: -1 })
    .limit(AUDIT_PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, AUDIT_PAGE_SIZE);

  const ids = [...new Set(page.flatMap((line) => line.subjectIds.map((id) => id.toString())))];
  // deleted:ok names of the people a line is about, deleted accounts included
  const users = ids.length ? await User.find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }, { username: 1 }).lean() : [];
  const names = new Map(users.map((u) => [u._id.toString(), u.username]));

  const rows: AuditRow[] = page.map((line) => ({
    seq: line.seq,
    at: line.at,
    actorKind: line.actor?.kind ?? "",
    actorName: line.actor?.name ?? null,
    kind: line.kind,
    targetKind: line.target?.kind ?? null,
    targetId: line.target?.id?.toString() ?? null,
    subjects: line.subjectIds.map((id) => names.get(id.toString()) ?? id.toString().slice(-6)),
    reason: line.reason ?? null,
    detail: line.detail ?? null,
    ip: line.ip ?? null,
    userAgent: line.userAgent ?? null,
  }));
  const last = page[page.length - 1];
  return { rows, next: found.length > AUDIT_PAGE_SIZE && last ? last.seq : null, notice: rows.length === 0 ? "No lines match." : null };
}
