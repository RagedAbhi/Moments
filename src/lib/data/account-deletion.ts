import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { sendAccountDeletedEmail } from "@/lib/email";
import { DeletedItem } from "@/models/deleted-item";
import { Friendship } from "@/models/friendship";
import { Invite } from "@/models/invite";
import { Moment } from "@/models/moment";
import { Notification } from "@/models/notification";
import { User } from "@/models/user";
import { recordActionFailed, recordAudit, recordAuditBestEffort, requireReason } from "./audit";
import { DataError, isDataError } from "./errors";
import { isHeld } from "./hold-check";
import { PURGE_BEING_ERASED } from "./purge-rules";
import { parseObjectId } from "./ids";
import { verifyPassword } from "./password";
import {
  HELD_MESSAGE,
  archiveMoment,
  collectIds,
  insertRows,
  isDuplicateKey,
  markRestored,
  restoreMomentRow,
  rollback,
  type Actor,
  type DeletedLean,
  type Row,
} from "./retention";
import {
  accountUndoDays,
  addDays,
  isValidPassword,
  retentionDays,
} from "./rules";
import { assertNotThrottled, ipKey, recordFailure, userKey } from "./throttle";

// Spec 0021 AC-6, AC-7, AC-10, AC-17. Delete my account hides the person and keeps a copy of what they authored.
// Every step is safe to run again, so `finishAccountDeletion` can finish a delete that stopped halfway.

/**
 * AC-6. Needs the current password and uses the sign in throttle. Marks the account deleted first (one conditional
 * update, which also ends every session), then finishes the other steps before it returns.
 */
export async function deleteAccount(
  viewerId: string,
  input: { password: string; ip: string },
): Promise<void> {
  const id = parseObjectId(viewerId);
  if (!id) throw new DataError("NOT_FOUND");

  await connectDb();
  // deleted:ok the signed in person deleting their own account
  const user = await User.findById(id, {
    username: 1,
    passwordHash: 1,
    deletedAt: 1,
  }).lean();
  if (!user || user.deletedAt) throw new DataError("NOT_FOUND");

  const keys = [ipKey(input.ip), userKey(user.username)];
  await assertNotThrottled(keys);
  const ok =
    typeof input.password === "string" &&
    isValidPassword(input.password) &&
    (await verifyPassword(user.passwordHash, input.password));
  if (!ok) {
    await recordFailure(keys);
    throw new DataError("WRONG_PASSWORD");
  }

  // Spec 0023 AC-5. One line before the account is marked deleted; the Moments archived inside write none of their
  // own. If it cannot be written, the account is not deleted.
  const [momentCount, friendshipCount] = await Promise.all([
    Moment.countDocuments({ authorId: id }),
    Friendship.countDocuments({ userIds: id }), // deleted:ok this is the deleting person's own rows
  ]);
  const actor = { kind: "user", id } as const;
  const line = await recordAudit({
    actor,
    kind: "account.deleted",
    target: { kind: "account", id },
    subjectIds: [id],
    detail: `moments=${momentCount} friendships=${friendshipCount}`,
  });
  const deletedAt = new Date();
  const marked = await User.updateOne(
    { _id: id, deletedAt: { $exists: false } },
    {
      $set: {
        deletedAt,
        undoUntil: addDays(deletedAt, accountUndoDays()),
        purgeAfter: addDays(deletedAt, retentionDays()),
        deletedBatchId: new Types.ObjectId(),
      },
      $inc: { sessionVersion: 1 },
      $unset: { deletionDoneAt: 1 },
    },
  );
  if (marked.matchedCount === 0) {
    await recordActionFailed(actor, line.seq, { kind: "account", id }, [id]);
    throw new DataError("NOT_FOUND");
  }
  await finishAccountDeletion(viewerId);
}

/**
 * AC-6. Repeats any missing step, in order, and sets `deletionDoneAt` last. Safe to run again. Called by the delete
 * action, by the restore sign in path, and later by the admin and the purge. Does nothing for a live account.
 */
export async function finishAccountDeletion(userId: string): Promise<void> {
  const id = parseObjectId(userId);
  if (!id) return;
  await connectDb();
  // deleted:ok this is the deleted account
  const user = await User.findById(id, {
    deletedAt: 1,
    deletedBatchId: 1,
    deletionDoneAt: 1,
    email: 1,
    emailVerifiedAt: 1,
    undoUntil: 1,
    displayName: 1,
  }).lean();
  if (!user?.deletedAt || !user.deletedBatchId || user.deletionDoneAt) return;
  const { deletedAt, deletedBatchId: batchId } = user;
  const by: Actor = { kind: "user", id };

  // 1. Every Moment the person authored, with its Echoes and Keepsakes. A Moment whose archive row exists but whose
  //    live row is already gone is found through the batch, so a half finished one is finished too.
  const live = await Moment.find({ authorId: id }, { _id: 1 }).lean();
  const started = await DeletedItem.find(
    { batchId, kind: "moment", active: true },
    { sourceId: 1 },
  ).lean();
  const momentIds = collectIds(
    live.map((m) => m._id),
    started.map((r) => r.sourceId),
  );
  for (const momentId of momentIds)
    await archiveMoment(momentId, by, "account_deleted", {
      batchId,
      now: deletedAt,
    });

  // 2. Every friendship row, accepted and pending, and the person's pending tags on other people's Moments.
  const friendships = await Friendship.find({ userIds: id }).lean(); // deleted:ok this is the deleted person's own rows
  for (const row of friendships)
    await archiveFriendship(row as unknown as Row, id, batchId, deletedAt);
  await Moment.updateMany(
    { pendingCompanionIds: id },
    { $pull: { pendingCompanionIds: id } },
  );

  // 3. Open invites, 4. notifications the person caused (not archived, AC-5).
  await Invite.updateMany(
    { inviterId: id, usedAt: null, cancelledAt: null },
    { $set: { cancelledAt: deletedAt } },
  );
  await Notification.deleteMany({ actorId: id });

  // 5. The confirmation mail, skipped without a confirmed address. A mail failure never undoes the delete.
  if (user.email && user.emailVerifiedAt && user.undoUntil) {
    try {
      await sendAccountDeletedEmail(user.email, {
        undoUntil: user.undoUntil,
        keepDays: retentionDays(),
      });
    } catch {
      console.error("[account] deletion mail failed");
    }
  }

  // 6. Last.
  await User.updateOne(
    {
      _id: id,
      deletedAt: { $exists: true },
      deletionDoneAt: { $exists: false },
    },
    { $set: { deletionDoneAt: new Date() } },
  );
}

async function archiveFriendship(
  row: Row,
  ownerId: Types.ObjectId,
  batchId: Types.ObjectId,
  deletedAt: Date,
): Promise<void> {
  const userIds = row.userIds as Types.ObjectId[];
  const otherId = userIds.find((u) => !u.equals(ownerId)) ?? ownerId;
  // A pending request where the other person tagged this one: those Moments are remembered so a restore can tag again.
  const tagged =
    row.status === "pending"
      ? await Moment.find(
          { authorId: otherId, pendingCompanionIds: ownerId },
          { _id: 1 },
        ).lean()
      : [];
  try {
    await DeletedItem.create({
      kind: "friendship",
      sourceId: row._id,
      ownerId,
      snapshot: row,
      deletedAt,
      deletedBy: { kind: "user", id: ownerId },
      reason: "account_deleted",
      batchId,
      purgeAfter: addDays(deletedAt, retentionDays()),
      subjectIds: collectIds(userIds),
      ...(tagged.length > 0
        ? { pendingTagMomentIds: tagged.map((m) => m._id) }
        : {}),
      active: true,
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  const saved = await DeletedItem.exists({
    kind: "friendship",
    sourceId: row._id,
    active: true,
  });
  if (!saved) throw new Error("The archive row could not be read back.");
  await Friendship.deleteOne({ _id: row._id });
}

// -- Restore -----------------------------------------------------------------------------------

export type RestoredAccount = { id: string; sessionVersion: number };

/**
 * AC-7. The person pressed Restore on the page the right password led to. Works only while `deletedAt` is set and
 * the undo window is open, with one conditional update, so the restore cookie cannot be used twice. After the window
 * only the admin can restore (`restoreAccountAsAdmin`).
 */
export async function restoreAccount(userId: string): Promise<RestoredAccount> {
  // Spec 0025 AC-7. A held account behaves exactly like one whose window is over: the same error, nothing about a hold.
  if (await isHeld({ kind: "user", id: userId })) throw new DataError("TOKEN_EXPIRED");
  let restored: RestoredAccount;
  try {
    restored = await restoreAccountCore(userId, true);
  } catch (error) {
    // A hold placed while the restore ran made it roll back. The person still sees the plain "gone" answer.
    if (isDataError(error, "NOT_RESTORABLE") && error.message === HELD_MESSAGE) throw new DataError("TOKEN_EXPIRED");
    throw error;
  }
  // Spec 0023. The owner's own restore is user activity: the line is best effort and follows the restore.
  await recordAuditBestEffort({
    actor: { kind: "user", id: restored.id },
    kind: "account.restored",
    target: { kind: "account", id: restored.id },
    subjectIds: [restored.id],
  });
  return restored;
}

/** AC-7, AC-10. The admin can restore after the 14 days too. The actor and reason are recorded by the audit trail (spec 0023). */
export async function restoreAccountAsAdmin(
  actor: Actor,
  userId: string,
  reason: string,
): Promise<RestoredAccount> {
  if (actor.kind !== "admin" && actor.kind !== "system")
    throw new DataError("NOT_FOUND");
  // Spec 0023 AC-6. A written reason, and the line first: no line, no restore.
  const why = requireReason(reason);
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  // Spec 0025 AC-7. A held account cannot be restored, and the check runs before the audit line.
  if (await isHeld({ kind: "user", id })) throw new DataError("NOT_RESTORABLE", HELD_MESSAGE);
  const line = await recordAudit({
    actor,
    kind: "account.restored",
    target: { kind: "account", id },
    subjectIds: [id],
    reason: why,
  });
  try {
    return await restoreAccountCore(userId, false);
  } catch (error) {
    await recordActionFailed(actor, line.seq, { kind: "account", id }, [id]);
    throw error;
  }
}

async function restoreAccountCore(
  userId: string,
  enforceWindow: boolean,
): Promise<RestoredAccount> {
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  await finishAccountDeletion(userId); // the batch must be complete before it is restored

  const now = new Date();
  const before = await User.findOneAndUpdate(
    {
      _id: id,
      deletedAt: { $exists: true },
      // Spec 0026 AC-7: an account the purge has claimed, or already erased, cannot be restored.
      purgeStartedAt: { $exists: false },
      purgedAt: { $exists: false },
      ...(enforceWindow ? { undoUntil: { $gt: now } } : {}),
    },
    {
      $unset: { deletedAt: 1, undoUntil: 1, purgeAfter: 1, deletionDoneAt: 1 },
      $inc: { sessionVersion: 1 },
    },
    {
      returnDocument: "before",
      projection: {
        deletedAt: 1,
        undoUntil: 1,
        purgeAfter: 1,
        deletionDoneAt: 1,
        deletedBatchId: 1,
      },
    },
  ).lean();
  if (!before) {
    // deleted:ok telling "too late" from "not deleted"
    const user = await User.findById(id, { deletedAt: 1, purgeStartedAt: 1, purgedAt: 1 }).lean();
    if (user?.purgeStartedAt || user?.purgedAt) throw new DataError("NOT_RESTORABLE", PURGE_BEING_ERASED);
    throw new DataError(user?.deletedAt ? "TOKEN_EXPIRED" : "NOT_FOUND");
  }

  try {
    if (before.deletedBatchId)
      await restoreAccountBatch(id, before.deletedBatchId);
  } catch (error) {
    // Put the account back as deleted so the batch can be restored again later (what already came back stays).
    await User.updateOne(
      { _id: id },
      {
        $set: {
          deletedAt: before.deletedAt,
          undoUntil: before.undoUntil,
          purgeAfter: before.purgeAfter,
          ...(before.deletionDoneAt
            ? { deletionDoneAt: before.deletionDoneAt }
            : {}),
        },
      },
    );
    throw error;
  }
  // Spec 0025 AC-7. A hold placed while this ran: put the account back as deleted, as for a failed batch.
  if (await isHeld({ kind: "user", id })) {
    await User.updateOne(
      { _id: id },
      {
        $set: {
          deletedAt: before.deletedAt,
          undoUntil: before.undoUntil,
          purgeAfter: before.purgeAfter,
          ...(before.deletionDoneAt ? { deletionDoneAt: before.deletionDoneAt } : {}),
        },
      },
    );
    throw new DataError("NOT_RESTORABLE", HELD_MESSAGE);
  }
  const after = await User.findByIdAndUpdate(
    id,
    { $unset: { deletedBatchId: 1 } },
    { returnDocument: "after", projection: { sessionVersion: 1 } },
  ).lean();
  return { id: id.toString(), sessionVersion: after?.sessionVersion ?? 0 };
}

/**
 * Undoes everything in one account deletion: the Moments, then the friendships. A friendship whose pair already
 * exists is skipped, and friendship hooks are not rerun. It tries every row and reports the first problem at the end,
 * so one Moment that cannot come back does not hold the rest. Safe to repeat: restored rows are no longer active.
 */
async function restoreAccountBatch(
  userId: Types.ObjectId,
  batchId: Types.ObjectId,
): Promise<void> {
  const rows = await DeletedItem.find({ batchId, active: true })
    .sort({ _id: 1 })
    .lean();
  let failure: unknown = null;
  for (const row of rows.filter((r) => r.kind === "moment")) {
    try {
      await restoreMomentRow(row as DeletedLean, { ownerCheck: false });
    } catch (error) {
      failure ??= error;
    }
  }
  for (const row of rows.filter((r) => r.kind === "friendship")) {
    try {
      await restoreFriendshipRow(row as DeletedLean, userId);
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
}

async function restoreFriendshipRow(
  row: DeletedLean,
  userId: Types.ObjectId,
): Promise<void> {
  const snap = row.snapshot as Row & { pairKey: string; status: string };
  // deleted:ok the pair key decides whether the pair came back some other way while the account was deleted
  const exists = await Friendship.exists({ pairKey: snap.pairKey });
  if (!exists) {
    const undo: Parameters<typeof rollback>[0] = [];
    try {
      await insertRows(Friendship as never, [snap], undo);
    } catch (error) {
      await rollback(undo);
      if (!isDuplicateKey(error)) throw error;
    }
  }
  if (snap.status === "pending" && row.pendingTagMomentIds?.length) {
    await Moment.updateMany(
      { _id: { $in: row.pendingTagMomentIds } },
      { $addToSet: { pendingCompanionIds: userId } },
    );
  }
  await markRestored(row._id);
}
