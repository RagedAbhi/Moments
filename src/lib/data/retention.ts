import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import {
  DeletedItem,
  type DeletedKind,
  type DeletedReason,
} from "@/models/deleted-item";
import { Echo } from "@/models/echo";
import { Keepsake } from "@/models/keepsake";
import { Moment } from "@/models/moment";
import { Notification } from "@/models/notification";
import { User } from "@/models/user";
import { recordActionFailed, recordAdminView, recordAudit, requireReason } from "./audit";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { isHeld } from "./hold-check";
import { parseObjectId } from "./ids";
import { PURGE_BEING_ERASED } from "./purge-rules";
import { addDays, retentionDays } from "./rules";
import type { AdminReasonType } from "./admin-rules";

// Spec 0021. Deleting a Moment or an Echo copies it into `DeletedItem` first, then removes the live rows. Nothing
// here erases an archive row or a photo file (AC-14). Only this file and `admin-console.ts` (spec 0024, reads only) read `DeletedItem`.

/** Who did it. Admin identities arrive with feature 31; until then callers pass a fixture. */
export type Actor = {
  kind: "user" | "admin" | "system";
  id: Types.ObjectId | null;
};

export type ArchiveOptions = {
  batchId?: Types.ObjectId;
  note?: string;
  /** Spec 0024. The kind of reason an admin picked. Stored on the archive row and named in the audit line. */
  adminReasonType?: AdminReasonType;
  /** For tests. Defaults to the server clock. */
  now?: Date;
};

export type Row = Record<string, unknown> & { _id: Types.ObjectId };
type SnapshotRows = { echoes: Row[]; keepsakes: Row[] };

export function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

export function collectIds(...sources: unknown[]): Types.ObjectId[] {
  const seen = new Map<string, Types.ObjectId>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value instanceof Types.ObjectId) seen.set(value.toString(), value);
  };
  sources.forEach(visit);
  return [...seen.values()];
}

/** Every user id in a Moment snapshot (AC-18): authors, Companions, pending tags, likers, Echo authors, mentions, uploaders. */
function momentSubjects(
  moment: Row,
  echoes: Row[],
  keepsakes: Row[],
): Types.ObjectId[] {
  return collectIds(
    moment.authorId,
    moment.companionIds,
    moment.pendingCompanionIds,
    moment.likedByIds,
    echoes.map((e) => [e.authorId, e.mentionIds]),
    keepsakes.map((k) => k.uploaderId),
  );
}

async function findActive(kind: DeletedKind, sourceId: Types.ObjectId) {
  return DeletedItem.findOne({ kind, sourceId, active: true }).lean();
}

/**
 * True when this person already started deleting this item, so the delete can be run again and finish
 * (AC-3: it does not depend on the live row still existing).
 */
export async function hasActiveArchive(
  kind: DeletedKind,
  sourceId: Types.ObjectId,
  actorId: Types.ObjectId,
): Promise<boolean> {
  await connectDb();
  const row = await DeletedItem.findOne(
    { kind, sourceId, active: true, "deletedBy.id": actorId },
    { _id: 1 },
  ).lean();
  return row !== null;
}

/**
 * Writes the archive row (or finds the one a failed earlier try left), checks it reads back, then removes the live
 * rows. Idempotent: a second call finishes the removal and makes no second row. Returns false when the Moment is
 * not live and has no active archive row.
 */
export async function archiveMoment(
  momentId: Types.ObjectId,
  deletedBy: Actor,
  reason: DeletedReason,
  options: ArchiveOptions = {},
): Promise<boolean> {
  await connectDb();
  let row = await findActive("moment", momentId);
  if (!row) {
    const moment = (await Moment.findById(momentId).lean()) as Row | null;
    if (!moment) return false;
    const echoes = (await Echo.find({ momentId }).lean()) as Row[];
    const keepsakes = (await Keepsake.find({ momentId }).lean()) as Row[];
    const deletedAt = options.now ?? new Date();
    const subjects = momentSubjects(moment, echoes, keepsakes);
    // Spec 0024. An admin delete carries a written reason, checked before anything is written.
    const adminReason = deletedBy.kind === "admin" ? requireReason(options.note) : undefined;
    // Spec 0023 AC-5. The line first, only on the path that creates the archive row, and not for the Moments of an
    // account delete (that has its own line). If it cannot be written, nothing is deleted.
    const line = options.batchId
      ? null
      : await recordAudit({
          actor: deletedBy,
          kind: "content.deleted",
          target: { kind: "moment", id: momentId },
          subjectIds: subjects,
          reason: adminReason,
          detail: `reason=${reason}${options.adminReasonType ? ` type=${options.adminReasonType}` : ""} keepsakes=${keepsakes.length} echoes=${echoes.length}`,
        });
    try {
      await DeletedItem.create({
        kind: "moment",
        sourceId: momentId,
        ownerId: moment.authorId as Types.ObjectId,
        snapshot: { moment, echoes, keepsakes },
        deletedAt,
        deletedBy,
        reason,
        reasonNote: options.note,
        adminReasonType: options.adminReasonType,
        batchId: options.batchId,
        purgeAfter: addDays(deletedAt, retentionDays()),
        subjectIds: subjects,
        active: true,
      });
    } catch (error) {
      // A second delete raced this one and won: carry on with its row.
      if (!isDuplicateKey(error)) {
        if (line)
          await recordActionFailed(deletedBy, line.seq, { kind: "moment", id: momentId }, subjects);
        throw error;
      }
    }
    // Read back before removing anything.
    row = await findActive("moment", momentId);
    if (!row) {
      if (line)
        await recordActionFailed(deletedBy, line.seq, { kind: "moment", id: momentId }, subjects);
      throw new Error("The archive row could not be read back.");
    }
  }
  await finishMomentRemoval(row._id, momentId);
  return true;
}

/**
 * The order matters: the Moment row first (adding an Echo is refused from then on), then Echoes and Keepsakes still
 * there. Anything not yet in the snapshot is added to it before it is erased, so an Echo added a moment earlier is
 * not lost. Repeats until nothing is left.
 */
async function finishMomentRemoval(
  archiveId: Types.ObjectId,
  momentId: Types.ObjectId,
): Promise<void> {
  await Moment.deleteOne({ _id: momentId });
  for (let pass = 0; pass < 5; pass += 1) {
    const [echoes, keepsakes] = (await Promise.all([
      Echo.find({ momentId }).lean(),
      Keepsake.find({ momentId }).lean(),
    ])) as [Row[], Row[]];
    if (echoes.length === 0 && keepsakes.length === 0) break;
    await addMissingToSnapshot(archiveId, { echoes, keepsakes });
    await Echo.deleteMany({ _id: { $in: echoes.map((e) => e._id) } });
    await Keepsake.deleteMany({ _id: { $in: keepsakes.map((k) => k._id) } });
  }
  await Notification.deleteMany({ momentId }); // includes the ones about its Echoes (AC-5, not archived)
}

/** Adds rows the snapshot does not hold yet. Reads the saved snapshot first so a retry never doubles a row. */
async function addMissingToSnapshot(
  archiveId: Types.ObjectId,
  rows: SnapshotRows,
): Promise<void> {
  const saved = await DeletedItem.findById(archiveId, { snapshot: 1 }).lean();
  const snap = (saved?.snapshot ?? {}) as { echoes?: Row[]; keepsakes?: Row[] };
  const known = (list: Row[] | undefined) =>
    new Set((list ?? []).map((r) => r._id.toString()));
  const knownEchoes = known(snap.echoes);
  const knownKeepsakes = known(snap.keepsakes);
  const newEchoes = rows.echoes.filter(
    (e) => !knownEchoes.has(e._id.toString()),
  );
  const newKeepsakes = rows.keepsakes.filter(
    (k) => !knownKeepsakes.has(k._id.toString()),
  );
  if (newEchoes.length === 0 && newKeepsakes.length === 0) return;

  const push: Record<string, unknown> = {};
  if (newEchoes.length > 0) push["snapshot.echoes"] = { $each: newEchoes };
  if (newKeepsakes.length > 0)
    push["snapshot.keepsakes"] = { $each: newKeepsakes };
  const subjects = collectIds(
    newEchoes.map((e) => [e.authorId, e.mentionIds]),
    newKeepsakes.map((k) => k.uploaderId),
  );
  await DeletedItem.collection.updateOne({ _id: archiveId }, {
    $push: push,
    $addToSet: { subjectIds: { $each: subjects } },
  } as never);
}

/** Same as `archiveMoment`, for one Echo. The Echo's Moment is left alone. Returns false when there is nothing to archive. */
export async function archiveEcho(
  echoId: Types.ObjectId,
  deletedBy: Actor,
  reason: DeletedReason,
  options: ArchiveOptions = {},
): Promise<boolean> {
  await connectDb();
  let row = await findActive("echo", echoId);
  if (!row) {
    const echo = (await Echo.findById(echoId).lean()) as Row | null;
    if (!echo) return false;
    const keepsakes = (await Keepsake.find({ echoId }).lean()) as Row[];
    const deletedAt = options.now ?? new Date();
    const subjects = collectIds(
      echo.authorId,
      echo.mentionIds,
      keepsakes.map((k) => k.uploaderId),
    );
    // Spec 0024. An admin delete carries a written reason, checked before anything is written.
    const adminReason = deletedBy.kind === "admin" ? requireReason(options.note) : undefined;
    // Spec 0023 AC-5. The line first (see archiveMoment).
    const line = options.batchId
      ? null
      : await recordAudit({
          actor: deletedBy,
          kind: "content.deleted",
          target: { kind: "echo", id: echoId },
          subjectIds: subjects,
          reason: adminReason,
          detail: `reason=${reason}${options.adminReasonType ? ` type=${options.adminReasonType}` : ""} keepsakes=${keepsakes.length} echoes=1`,
        });
    try {
      await DeletedItem.create({
        kind: "echo",
        sourceId: echoId,
        ownerId: echo.authorId as Types.ObjectId,
        momentId: echo.momentId as Types.ObjectId,
        snapshot: { echo, keepsakes },
        deletedAt,
        deletedBy,
        reason,
        reasonNote: options.note,
        adminReasonType: options.adminReasonType,
        batchId: options.batchId,
        purgeAfter: addDays(deletedAt, retentionDays()),
        subjectIds: subjects,
        active: true,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) {
        if (line)
          await recordActionFailed(deletedBy, line.seq, { kind: "echo", id: echoId }, subjects);
        throw error;
      }
    }
    row = await findActive("echo", echoId);
    if (!row) {
      if (line)
        await recordActionFailed(deletedBy, line.seq, { kind: "echo", id: echoId }, subjects);
      throw new Error("The archive row could not be read back.");
    }
  }

  await Echo.deleteOne({ _id: echoId });
  for (let pass = 0; pass < 3; pass += 1) {
    const keepsakes = (await Keepsake.find({ echoId }).lean()) as Row[];
    if (keepsakes.length === 0) break;
    await addMissingToSnapshot(row._id, { echoes: [], keepsakes });
    await Keepsake.deleteMany({ _id: { $in: keepsakes.map((k) => k._id) } });
  }
  await Notification.deleteMany({ echoId });
  return true;
}

// ---------------------------------------------------------------------------------------------
// Admin side data functions (spec 0021 AC-10 to AC-12, AC-17). They are not wired to any route or Server Action:
// feature 31 puts the admin session in front of them. Until then tests pass a fixture actor.

function requireAdmin(actor: Actor): void {
  if (actor.kind !== "admin" && actor.kind !== "system")
    throw new DataError("NOT_FOUND");
}

export type DeletedFilter = {
  kind?: DeletedKind;
  ownerId?: string;
  deletedFrom?: Date;
  deletedTo?: Date;
  /** true: only restored rows. false: only rows still archived. Missing: both. */
  restored?: boolean;
  /** Everything that mentions this person (AC-18). */
  subjectId?: string;
};

export type DeletedSummary = {
  id: string;
  kind: DeletedKind;
  sourceId: string;
  ownerId: string;
  momentId: string | null;
  deletedAt: Date;
  deletedBy: { kind: string; id: string | null };
  reason: DeletedReason;
  reasonNote: string | null;
  /** Spec 0024. Only set on an admin delete. */
  adminReasonType: string | null;
  /** Spec 0024 AC-12. Each time the purge date was moved later. */
  extensions: { at: Date; by: { kind: string; id: string | null }; note: string; from: Date; to: Date }[];
  batchId: string | null;
  purgeAfter: Date;
  restoredAt: Date | null;
};

export type DeletedLean = NonNullable<Awaited<ReturnType<typeof findActive>>>;

function toSummary(row: DeletedLean): DeletedSummary {
  return {
    id: row._id.toString(),
    kind: row.kind,
    sourceId: row.sourceId.toString(),
    ownerId: row.ownerId.toString(),
    momentId: row.momentId?.toString() ?? null,
    deletedAt: row.deletedAt,
    deletedBy: {
      kind: row.deletedBy.kind,
      id: row.deletedBy.id?.toString() ?? null,
    },
    reason: row.reason,
    reasonNote: row.reasonNote ?? null,
    adminReasonType: row.adminReasonType ?? null,
    extensions: (row.extensions ?? []).map((e) => ({
      at: e.at,
      by: { kind: e.by?.kind ?? "system", id: e.by?.id?.toString() ?? null },
      note: e.note,
      from: e.from,
      to: e.to,
    })),
    batchId: row.batchId?.toString() ?? null,
    purgeAfter: row.purgeAfter,
    restoredAt: row.restoredAt ?? null,
  };
}

/** AC-12: archived items, newest delete first, with a stable cursor. The snapshot is left out; use `getDeleted`. */
export async function listDeleted(
  actor: Actor,
  filter: DeletedFilter = {},
  cursor?: string | null,
  pageSize = 50,
): Promise<{ items: DeletedSummary[]; nextCursor: string | null }> {
  requireAdmin(actor);
  const query: Record<string, unknown> = {};
  if (filter.kind) query.kind = filter.kind;
  if (filter.ownerId) {
    const owner = parseObjectId(filter.ownerId);
    if (!owner) throw new DataError("NOT_FOUND");
    query.ownerId = owner;
  }
  if (filter.subjectId) {
    const subject = parseObjectId(filter.subjectId);
    if (!subject) throw new DataError("NOT_FOUND");
    query.subjectIds = subject;
  }
  const range: Record<string, Date> = {};
  if (filter.deletedFrom) range.$gte = filter.deletedFrom;
  if (filter.deletedTo) range.$lte = filter.deletedTo;
  const after = cursor ? decodeCursor(cursor) : null;
  const and: Record<string, unknown>[] = [];
  if (Object.keys(range).length > 0) and.push({ deletedAt: range });
  if (filter.restored === true) and.push({ restoredAt: { $exists: true } });
  if (filter.restored === false) and.push({ restoredAt: { $exists: false } });
  if (after)
    and.push({
      $or: [
        { deletedAt: { $lt: after.createdAt } },
        { deletedAt: after.createdAt, _id: { $lt: after.id } },
      ],
    });
  if (and.length > 0) query.$and = and;

  await connectDb();
  const rows = await DeletedItem.find(query, { snapshot: 0 })
    .sort({ deletedAt: -1, _id: -1 })
    .limit(pageSize + 1)
    .lean();
  const page = rows.slice(0, pageSize);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => toSummary(r as DeletedLean)),
    nextCursor:
      rows.length > pageSize && last
        ? encodeCursor(last.deletedAt, last._id)
        : null,
  };
}

/** AC-12: one archived item in full, snapshot included. */
export async function getDeleted(
  actor: Actor,
  id: string,
): Promise<DeletedSummary & { snapshot: unknown; subjectIds: string[] }> {
  requireAdmin(actor);
  const archiveId = parseObjectId(id);
  if (!archiveId) throw new DataError("NOT_FOUND");
  await connectDb();
  const row = await DeletedItem.findById(archiveId).lean();
  if (!row) throw new DataError("NOT_FOUND");
  // Spec 0023 AC-7. Opening one item is recorded first, and fails closed: no line, no read.
  await recordAdminView(
    actor,
    row.kind === "friendship"
      ? { kind: "account", id: row.ownerId }
      : { kind: row.kind, id: row.sourceId },
    row.subjectIds,
    `archive=${row._id}`,
  );
  return {
    ...toSummary(row as DeletedLean),
    snapshot: row.snapshot,
    subjectIds: row.subjectIds.map(String),
  };
}

/** AC-11: moves `purgeAfter` later, never earlier. A note is required. */
export async function extendPurge(
  actor: Actor,
  id: string,
  newDate: Date,
  note: string,
): Promise<void> {
  requireAdmin(actor);
  const archiveId = parseObjectId(id);
  if (!archiveId) throw new DataError("NOT_FOUND");
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length < 1 || text.length > 500)
    throw new DataError(
      "INVALID_DATE",
      "A note of 1 to 500 characters is required.",
    );
  if (
    !(newDate instanceof Date) ||
    Number.isNaN(newDate.getTime()) ||
    newDate.getTime() <= Date.now()
  )
    throw new DataError("INVALID_DATE");

  await connectDb();
  const row = await DeletedItem.findById(archiveId, {
    purgeAfter: 1,
    purgeStartedAt: 1,
    kind: 1,
    sourceId: 1,
    ownerId: 1,
    subjectIds: 1,
  }).lean();
  if (!row) throw new DataError("NOT_FOUND");
  // Spec 0026 AC-7: a claimed row is being erased and cannot be moved.
  if (row.purgeStartedAt) throw new DataError("BEING_ERASED");
  if (newDate.getTime() <= row.purgeAfter.getTime())
    throw new DataError("INVALID_DATE");
  // Spec 0023 AC-6. The line first, with the admin's reason; no line, no change.
  const target =
    row.kind === "friendship"
      ? ({ kind: "account", id: row.ownerId } as const)
      : ({ kind: row.kind, id: row.sourceId } as const);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const line = await recordAudit({
    actor,
    kind: "retention.extended",
    target,
    subjectIds: row.subjectIds,
    reason: text,
    detail: `from=${day(row.purgeAfter)} to=${day(newDate)} archive=${archiveId}`,
  });
  // Conditional on the stored date, so a racing extend can never move it earlier.
  const done = await DeletedItem.updateOne(
    { _id: archiveId, purgeAfter: { $lt: newDate }, purgeStartedAt: { $exists: false } },
    {
      $set: { purgeAfter: newDate },
      $push: {
        extensions: {
          at: new Date(),
          by: actor,
          note: text,
          from: row.purgeAfter,
          to: newDate,
        },
      },
    },
  );
  if (done.matchedCount === 0) {
    await recordActionFailed(actor, line.seq, target, row.subjectIds);
    throw new DataError("INVALID_DATE");
  }
}

// -- Restore -----------------------------------------------------------------------------------

/** A Keepsake with one of these ids, or one of these storage keys (the key is unique), is already live. */
function keepsakesLive(keepsakes: Row[]) {
  return Keepsake.exists({
    $or: [
      { _id: { $in: keepsakes.map((k) => k._id) } },
      { key: { $in: keepsakes.map((k) => String(k.key)) } },
    ],
  });
}

type RawModel = {
  collection: { insertOne(doc: never): Promise<unknown> };
  deleteOne(filter: { _id: Types.ObjectId }): PromiseLike<unknown>;
};
type Undo = { model: RawModel; id: Types.ObjectId };

/** Inserts the rows with their original ids, one by one, remembering each so a failure removes exactly those. */
export async function insertRows(
  model: RawModel,
  rows: Row[],
  undo: Undo[],
): Promise<void> {
  for (const row of rows) {
    await model.collection.insertOne(row as never);
    undo.push({ model, id: row._id });
  }
}

export async function rollback(undo: Undo[]): Promise<void> {
  for (const step of [...undo].reverse())
    await Promise.resolve(step.model.deleteOne({ _id: step.id })).catch(
      () => undefined,
    );
}

export async function markRestored(
  archiveId: Types.ObjectId,
  now = new Date(),
): Promise<void> {
  await DeletedItem.updateOne(
    { _id: archiveId, active: true },
    { $set: { restoredAt: now }, $unset: { active: 1, restoringAt: 1 } },
  );
}

/**
 * Spec 0026 AC-7. A restore takes this guard before it inserts anything: it needs the row active and not claimed by the
 * purge, and sets `restoringAt`, which the purge respects for 15 minutes. A refusal says why and changes nothing.
 */
export async function takeRestoreGuard(archiveId: Types.ObjectId): Promise<void> {
  const taken = await DeletedItem.updateOne(
    { _id: archiveId, active: true, purgeStartedAt: { $exists: false } },
    { $set: { restoringAt: new Date() } },
  );
  if (taken.matchedCount > 0) return;
  const now = await DeletedItem.findById(archiveId, { purgeStartedAt: 1 }).lean();
  throw new DataError("NOT_RESTORABLE", now?.purgeStartedAt ? PURGE_BEING_ERASED : "Already restored.");
}

export async function dropRestoreGuard(archiveId: Types.ObjectId): Promise<void> {
  await DeletedItem.updateOne({ _id: archiveId }, { $unset: { restoringAt: 1 } }).catch(() => undefined);
}

/**
 * Puts a Moment, its Echoes and Keepsakes back with the same ids. Refused (NOT_RESTORABLE) when a live row with an
 * id already exists, or, unless `ownerCheck` is off, when the author's account is deleted. Removes what it inserted
 * if it fails, and sets `restoredAt` last, so it is safe to repeat and to resume (AC-17).
 */
export async function restoreMomentRow(
  row: DeletedLean,
  options: { ownerCheck: boolean },
): Promise<void> {
  await takeRestoreGuard(row._id);
  try {
    await restoreMomentRowGuarded(row, options);
  } catch (error) {
    await dropRestoreGuard(row._id);
    throw error;
  }
}

async function restoreMomentRowGuarded(
  row: DeletedLean,
  options: { ownerCheck: boolean },
): Promise<void> {
  const snap = row.snapshot as {
    moment: Row;
    echoes?: Row[];
    keepsakes?: Row[];
  };
  const echoes = snap.echoes ?? [];
  const keepsakes = snap.keepsakes ?? [];
  if (options.ownerCheck) {
    // deleted:ok this read is the deleted check
    const owner = await User.findById(row.ownerId, { deletedAt: 1 }).lean();
    if (!owner || owner.deletedAt)
      throw new DataError(
        "NOT_RESTORABLE",
        "Restore the author account first.",
      );
  }
  const [momentLive, echoLive, keepsakeLive] = await Promise.all([
    Moment.exists({ _id: row.sourceId }),
    echoes.length
      ? Echo.exists({ _id: { $in: echoes.map((e) => e._id) } })
      : null,
    keepsakes.length ? keepsakesLive(keepsakes) : null,
  ]);
  if (momentLive || echoLive || keepsakeLive)
    throw new DataError(
      "NOT_RESTORABLE",
      "Something with the same id is already live.",
    );

  const undo: Undo[] = [];
  try {
    await insertRows(Moment as unknown as RawModel, [snap.moment], undo);
    await insertRows(Echo as unknown as RawModel, echoes, undo);
    await insertRows(Keepsake as unknown as RawModel, keepsakes, undo);
  } catch (error) {
    await rollback(undo);
    if (isDuplicateKey(error))
      throw new DataError(
        "NOT_RESTORABLE",
        "Something with the same id is already live.",
      );
    throw error;
  }
  // Spec 0025 AC-7: a hold may have appeared since the check at the start. Re-check just before the commit.
  if (await heldRow(row)) {
    await rollback(undo);
    throw new DataError("NOT_RESTORABLE", HELD_MESSAGE);
  }
  await markRestored(row._id);
}

/** Spec 0025 AC-7. The words the admin sees when a restore is refused because of a hold. */
export const HELD_MESSAGE = "Under legal hold. Release it first.";

export const heldRow = (row: DeletedLean) =>
  isHeld({ kind: row.kind, sourceId: row.sourceId, batchId: row.batchId, momentId: row.momentId });

async function restoreEchoRow(row: DeletedLean): Promise<void> {
  await takeRestoreGuard(row._id);
  try {
    await restoreEchoRowGuarded(row);
  } catch (error) {
    await dropRestoreGuard(row._id);
    throw error;
  }
}

async function restoreEchoRowGuarded(row: DeletedLean): Promise<void> {
  const snap = row.snapshot as { echo: Row; keepsakes?: Row[] };
  const keepsakes = snap.keepsakes ?? [];
  if (!(await Moment.exists({ _id: row.momentId })))
    throw new DataError("NOT_RESTORABLE", "The Moment is not live.");
  const [echoLive, keepsakeLive] = await Promise.all([
    Echo.exists({ _id: row.sourceId }),
    keepsakes.length ? keepsakesLive(keepsakes) : null,
  ]);
  if (echoLive || keepsakeLive)
    throw new DataError(
      "NOT_RESTORABLE",
      "Something with the same id is already live.",
    );

  const undo: Undo[] = [];
  try {
    await insertRows(Echo as unknown as RawModel, [snap.echo], undo);
    await insertRows(Keepsake as unknown as RawModel, keepsakes, undo);
  } catch (error) {
    await rollback(undo);
    if (isDuplicateKey(error))
      throw new DataError(
        "NOT_RESTORABLE",
        "Something with the same id is already live.",
      );
    throw error;
  }
  if (await heldRow(row)) {
    await rollback(undo);
    throw new DataError("NOT_RESTORABLE", HELD_MESSAGE);
  }
  await markRestored(row._id);
}

/**
 * AC-10, AC-17: restores one archived Moment or Echo. Any actor kind may restore; the admin console (feature 31) is
 * the only caller for now. An account's friendship rows come back only with the account restore.
 */
export async function restoreDeleted(
  actor: Actor,
  id: string,
  reason?: string,
): Promise<void> {
  // Spec 0023 AC-6. An admin or system restore carries a written reason; a person undoing their own delete does not.
  const why = actor.kind === "user" ? undefined : requireReason(reason);
  const archiveId = parseObjectId(id);
  if (!archiveId) throw new DataError("NOT_FOUND");
  await connectDb();
  const row = await DeletedItem.findById(archiveId).lean();
  if (!row) throw new DataError("NOT_FOUND");
  if (!row.active) throw new DataError("NOT_RESTORABLE", "Already restored.");
  // Spec 0026 AC-7. A claimed row is being erased; the check runs before the audit line, so a refusal changes nothing.
  if (row.purgeStartedAt) throw new DataError("NOT_RESTORABLE", PURGE_BEING_ERASED);
  if (row.kind === "friendship")
    throw new DataError("NOT_RESTORABLE", "Restore the account instead.");
  // Spec 0025 AC-7. A held item cannot be restored; the check runs before the audit line, so a refusal changes nothing.
  if (await heldRow(row as DeletedLean)) throw new DataError("NOT_RESTORABLE", HELD_MESSAGE);
  const target = { kind: row.kind, id: row.sourceId } as const;
  const line = await recordAudit({
    actor,
    kind: "item.restored",
    target,
    subjectIds: row.subjectIds,
    reason: why,
    detail: `archive=${archiveId}`,
  });
  try {
    if (row.kind === "moment")
      await restoreMomentRow(row as DeletedLean, { ownerCheck: true });
    else await restoreEchoRow(row as DeletedLean);
  } catch (error) {
    await recordActionFailed(actor, line.seq, target, row.subjectIds);
    throw error;
  }
}
