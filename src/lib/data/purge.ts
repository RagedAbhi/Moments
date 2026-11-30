import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { sendPurgeAlertEmail } from "@/lib/email";
import { deleteAllVersions } from "@/lib/storage";
import { Admin } from "@/models/admin";
import { DeletedItem, type DeletedItemDoc } from "@/models/deleted-item";
import { EmailToken } from "@/models/email-token";
import { Invite } from "@/models/invite";
import { Keepsake } from "@/models/keepsake";
import { Notification } from "@/models/notification";
import { PurgeRun } from "@/models/purge-run";
import { User } from "@/models/user";
import { requireAdminOnly } from "./admin-console";
import { recordAudit, recordAuditBestEffort } from "./audit";
import { heldTargets, isHeld, type HeldInput } from "./hold-check";
import {
  PURGE,
  PURGE_RULES,
  emptyCounts,
  purgeIsLive,
  type PurgeCounts,
  type PurgeMode,
  type PurgeStatus,
} from "./purge-rules";
import type { Actor } from "./retention";

// Spec 0026. The daily purge: erases archive rows and deleted accounts past their purge date and not under a legal
// hold, with their photo files. Dry unless `PURGE_LIVE=1`. Every erase is claimed first, so a hold or a restore can
// never meet a half erased item (AC-6, AC-7). Nothing here logs an id, a title or a name: errors are logged by type.

const SYSTEM = { kind: "system", id: null } as const;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

type Row = DeletedItemDoc & { _id: Types.ObjectId };

const errorName = (error: unknown): string =>
  (error instanceof Error ? error.name : "Error").slice(0, 80);

// -- Candidates ----------------------------------------------------------------------------------------------------

/** Batches that still belong to a deleted account. Rows of a restored account keep their batch id but are ordinary. */
async function deletedBatchIds(): Promise<Types.ObjectId[]> {
  // deleted:ok the purge reads deleted accounts on purpose
  return (await User.distinct("deletedBatchId", {
    deletedAt: { $exists: true },
    deletedBatchId: { $exists: true },
  })) as Types.ObjectId[];
}

/** AC-4. Ordinary archive rows that are due, or already claimed and waiting to be finished. */
function dueItemFilter(now: Date, batchIds: Types.ObjectId[]) {
  return {
    kind: { $in: ["moment", "echo"] as ("moment" | "echo")[] },
    $and: [
      {
        $or: [{ batchId: { $exists: false } }, { batchId: { $nin: batchIds } }],
      },
      { $or: [{ active: true }, { restoredAt: { $exists: true } }] },
      {
        $or: [
          { purgeStartedAt: { $exists: true } },
          { purgeAfter: { $lte: now } },
        ],
      },
    ],
  };
}

/** AC-9. Deleted accounts that are due, or already claimed and waiting to be finished. */
function dueAccountFilter(now: Date) {
  return {
    deletedAt: { $exists: true },
    purgedAt: { $exists: false },
    deletionDoneAt: { $exists: true },
    $or: [{ purgeStartedAt: { $exists: true } }, { purgeAfter: { $lte: now } }],
  };
}

const asHeldInput = (row: Row): HeldInput => ({
  kind: row.kind as "moment" | "echo" | "friendship",
  sourceId: row.sourceId,
  batchId: row.batchId ?? null,
  momentId: row.momentId ?? null,
});

function snapshotKeys(row: Row): string[] {
  const snap = row.snapshot as {
    keepsakes?: { key?: unknown; thumbKey?: unknown }[];
  } | null;
  const keys: string[] = [];
  for (const keepsake of snap?.keepsakes ?? []) {
    if (typeof keepsake.key === "string") keys.push(keepsake.key);
    if (typeof keepsake.thumbKey === "string") keys.push(keepsake.thumbKey);
  }
  return keys;
}

/** AC-8. A key a live Keepsake still uses is never erased. */
async function erasableKeys(keys: string[]): Promise<string[]> {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return [];
  const live = await Keepsake.find(
    { $or: [{ key: { $in: unique } }, { thumbKey: { $in: unique } }] },
    { key: 1, thumbKey: 1 },
  ).lean();
  const used = new Set(live.flatMap((k) => [k.key, k.thumbKey]));
  return unique.filter((key) => !used.has(key));
}

/** A restore that started less than 15 minutes ago keeps the purge away from its row (AC-7). */
const restoreGuardCutoff = (now: Date) =>
  new Date(now.getTime() - PURGE.restoreGuardMinutes * MINUTE);

// -- One archive row -----------------------------------------------------------------------------------------------

type Outcome = "done" | "held" | "skipped" | "failed" | "would";

type Context = {
  now: Date;
  live: boolean;
  counts: PurgeCounts;
};

/** The audit stub of AC-10: kind, ids, the rule and counts. No title, text, name, email or filename. */
async function writeStub(
  target: { kind: "moment" | "echo" | "account"; id: Types.ObjectId },
  detail: string,
): Promise<number> {
  const line = await recordAudit({
    actor: SYSTEM,
    kind: "purge.done",
    target,
    detail,
  });
  return line.seq;
}

/** AC-6. Claim, then the hold check, then files, then the stub, then the row. Each step is safe to repeat. */
async function eraseRow(row: Row, ctx: Context): Promise<Outcome> {
  const isActive = Boolean(row.active);
  const files = isActive ? await erasableKeys(snapshotKeys(row)) : [];

  if (!ctx.live) {
    if (await isHeld(asHeldInput(row))) {
      ctx.counts.skippedHeld += 1;
      return "held";
    }
    tally(ctx.counts, row, files.length);
    return "would";
  }

  if (!row.purgeStartedAt) {
    // 1. The claim: one conditional update. A restore in progress, a moved date or a second run makes it match nothing.
    const claimed = await DeletedItem.updateOne(
      {
        _id: row._id,
        purgeAfter: { $lte: ctx.now },
        purgeStartedAt: { $exists: false },
        $and: [
          { $or: [{ active: true }, { restoredAt: { $exists: true } }] },
          {
            $or: [
              { restoringAt: { $exists: false } },
              { restoringAt: { $lt: restoreGuardCutoff(ctx.now) } },
            ],
          },
        ],
      },
      { $set: { purgeStartedAt: ctx.now } },
    );
    if (claimed.matchedCount === 0) return "skipped";
    // 2. Only now the hold check. A hold made before the claim shows here; one made after is undone by `placeHold`.
    if (await isHeld(asHeldInput(row))) {
      await DeletedItem.updateOne(
        { _id: row._id, stubSeq: { $exists: false } },
        { $unset: { purgeStartedAt: 1 } },
      );
      ctx.counts.skippedHeld += 1;
      return "held";
    }
  }

  // 3. Every file, in every stored version.
  if (files.length > 0) await deleteAllVersions(files);
  // 4. The stub, once. A resumed erase finds `stubSeq` and writes nothing.
  if (row.stubSeq === undefined || row.stubSeq === null) {
    const seq = await writeStub(
      { kind: row.kind as "moment" | "echo", id: row.sourceId },
      `rule=${PURGE_RULES.item} archive=${row._id} files=${files.length} rows=1`,
    );
    await DeletedItem.updateOne({ _id: row._id }, { $set: { stubSeq: seq } });
  }
  // 5. The row, and what pointed only at it. A restored copy leaves the live item and its pointers alone.
  if (isActive) {
    if (row.kind === "moment") {
      await Notification.deleteMany({ momentId: row.sourceId });
      await Invite.deleteMany({ momentId: row.sourceId });
    } else {
      await Notification.deleteMany({ echoId: row.sourceId });
    }
  }
  await DeletedItem.deleteOne({
    _id: row._id,
    purgeStartedAt: { $exists: true },
  });
  tally(ctx.counts, row, files.length);
  return "done";
}

function tally(counts: PurgeCounts, row: Row, files: number) {
  counts.files += files;
  if (!row.active) counts.restoredCopies += 1;
  else if (row.kind === "moment") counts.moments += 1;
  else counts.echoes += 1;
}

// -- One account ---------------------------------------------------------------------------------------------------

/** What an erased account row keeps (AC-9): the id, the dates and nothing else about the person. */
const TOMBSTONE_UNSET = {
  username: 1,
  displayName: 1,
  passwordHash: 1,
  sessionVersion: 1,
  email: 1,
  emailVerifiedAt: 1,
  colour: 1,
  emoji: 1,
  avatar: 1,
  pendingUntil: 1,
  pendingInviterId: 1,
  undoUntil: 1,
  purgeAfter: 1,
  deletedBatchId: 1,
  deletionDoneAt: 1,
  purgeExtensions: 1,
  purgeStartedAt: 1,
  stubSeq: 1,
  lastSeenAt: 1,
} as const;

type AccountRow = {
  _id: Types.ObjectId;
  purgeAfter?: Date;
  purgeStartedAt?: Date;
  stubSeq?: number;
  deletedBatchId?: Types.ObjectId;
  email?: string;
  avatar?: { key?: string | null; thumbKey?: string | null } | null;
};

async function eraseAccount(
  user: AccountRow,
  ctx: Context,
): Promise<Outcome | "waiting"> {
  const batchId = user.deletedBatchId;
  if (!batchId) return "skipped";
  const rows = (await DeletedItem.find({
    batchId,
    active: true,
  }).lean()) as Row[];
  const avatarKeys = [user.avatar?.key, user.avatar?.thumbKey].filter(
    (k): k is string => typeof k === "string",
  );

  if (!user.purgeStartedAt) {
    // AC-9: due only when every active row of the batch is due, unclaimed and not mid restore.
    const guard = restoreGuardCutoff(ctx.now);
    const waits = rows.some(
      (r) =>
        !r.purgeAfter ||
        r.purgeAfter.getTime() > ctx.now.getTime() ||
        Boolean(r.purgeStartedAt) ||
        Boolean(r.restoringAt && r.restoringAt.getTime() >= guard.getTime()),
    );
    if (
      waits ||
      !user.purgeAfter ||
      user.purgeAfter.getTime() > ctx.now.getTime()
    ) {
      ctx.counts.notDue += 1;
      return "waiting";
    }
  }

  const heldAnywhere = async () =>
    (await isHeld({ kind: "user", id: user._id })) ||
    (await heldTargets(rows.map(asHeldInput))).some(Boolean);

  const moments = rows.filter((r) => r.kind === "moment").length;
  const friendships = rows.filter((r) => r.kind === "friendship").length;
  const fileKeys = await erasableKeys([
    ...rows.flatMap(snapshotKeys),
    ...avatarKeys,
  ]);

  if (!ctx.live) {
    if (await heldAnywhere()) {
      ctx.counts.skippedHeld += 1;
      return "held";
    }
    ctx.counts.accounts += 1;
    ctx.counts.moments += moments;
    ctx.counts.friendships += friendships;
    ctx.counts.files += fileKeys.length;
    return "would";
  }

  if (!user.purgeStartedAt) {
    const claimed = await User.updateOne(
      {
        _id: user._id,
        deletedAt: { $exists: true },
        purgedAt: { $exists: false },
        purgeStartedAt: { $exists: false },
        purgeAfter: { $lte: ctx.now },
      },
      { $set: { purgeStartedAt: ctx.now } },
    );
    if (claimed.matchedCount === 0) return "skipped";
    if (await heldAnywhere()) {
      await User.updateOne(
        { _id: user._id, stubSeq: { $exists: false } },
        { $unset: { purgeStartedAt: 1 } },
      );
      ctx.counts.skippedHeld += 1;
      return "held";
    }
  }
  // Claim every active row of the batch that is not claimed yet (a resumed run finds them already claimed).
  await DeletedItem.updateMany(
    { batchId, active: true, purgeStartedAt: { $exists: false } },
    { $set: { purgeStartedAt: ctx.now } },
  );

  if (fileKeys.length > 0) await deleteAllVersions(fileKeys);

  if (user.stubSeq === undefined || user.stubSeq === null) {
    const seq = await writeStub(
      { kind: "account", id: user._id },
      `rule=${PURGE_RULES.account} moments=${moments} friendships=${friendships} files=${fileKeys.length}`,
    );
    await User.updateOne({ _id: user._id }, { $set: { stubSeq: seq } });
  }

  // What pointed only at this person or their Moments.
  const momentIds = rows
    .filter((r) => r.kind === "moment")
    .map((r) => r.sourceId);
  if (momentIds.length > 0) {
    await Notification.deleteMany({ momentId: { $in: momentIds } });
    await Invite.deleteMany({ momentId: { $in: momentIds } });
  }
  await DeletedItem.deleteMany({ batchId, purgeStartedAt: { $exists: true } });
  await Notification.deleteMany({ recipientId: user._id });
  await Invite.deleteMany({ inviterId: user._id });
  if (user.email) await Invite.deleteMany({ email: user.email, usedAt: null });
  await EmailToken.deleteMany({ userId: user._id });

  // Last: the tombstone. Only now do the username and the email become free.
  await User.updateOne(
    { _id: user._id, purgeStartedAt: { $exists: true } },
    { $set: { purgedAt: ctx.now }, $unset: TOMBSTONE_UNSET },
  );
  ctx.counts.accounts += 1;
  ctx.counts.moments += moments;
  ctx.counts.friendships += friendships;
  ctx.counts.files += fileKeys.length;
  return "done";
}

// -- The run -------------------------------------------------------------------------------------------------------

export type PurgeOutcome =
  | { status: "already_running" }
  | { status: PurgeStatus; mode: PurgeMode; counts: PurgeCounts };

export type RunOptions = {
  /** For tests: the clock used for "is it due". Defaults to now. */
  now?: Date;
  /** For tests: force live or dry. Defaults to `PURGE_LIVE=1`. */
  live?: boolean;
  /** For tests: stop claiming after this many milliseconds. Defaults to 45 seconds. */
  deadlineMs?: number;
};

/**
 * AC-2 to AC-6, AC-9, AC-11, AC-15. One run, dry or live. Throws only when the database cannot be reached; everything
 * else is counted, and one failing item never stops the others.
 */
export async function runPurge(
  options: RunOptions = {},
): Promise<PurgeOutcome> {
  await connectDb();
  const now = options.now ?? new Date();
  const live = options.live ?? purgeIsLive();
  const mode: PurgeMode = live ? "live" : "dry";
  const startedAt = new Date();
  const deadline =
    Date.now() + (options.deadlineMs ?? PURGE.deadlineSeconds * 1000);

  // AC-3. A stale running record is replaced; a fresh one means another run is going.
  await PurgeRun.updateMany(
    {
      status: "running",
      startedAt: {
        $lt: new Date(startedAt.getTime() - PURGE.staleRunMinutes * MINUTE),
      },
    },
    { $set: { status: "failed", failure: "stale", finishedAt: startedAt } },
  );
  let run: { _id: Types.ObjectId };
  try {
    run = await PurgeRun.create({ startedAt, mode, status: "running" });
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      return { status: "already_running" };
    throw error;
  }

  const counts = emptyCounts();
  const ctx: Context = { now, live, counts };
  let status: PurgeStatus = "ok";
  let failure: string | undefined;

  const fail = async (
    kind: "moment" | "echo" | "account",
    id: Types.ObjectId,
    error: unknown,
  ) => {
    counts.failed += 1;
    console.error("purge item failed", errorName(error));
    await recordAuditBestEffort({
      actor: SYSTEM,
      kind: "purge.failed",
      target: { kind, id },
      detail: `error=${errorName(error)}`,
    });
  };

  try {
    const batchIds = await deletedBatchIds();
    const itemFilter = dueItemFilter(now, batchIds);
    const accountFilter = dueAccountFilter(now);
    const [itemsDue, accountsDue] = await Promise.all([
      DeletedItem.countDocuments(itemFilter),
      User.countDocuments(accountFilter),
    ]);

    // Archive rows, oldest date first (AC-5).
    const rows = (await DeletedItem.find(itemFilter)
      .sort({ purgeAfter: 1, _id: 1 })
      .limit(PURGE.itemCap)
      .lean()) as Row[];
    let itemsSeen = 0;
    for (const row of rows) {
      if (Date.now() > deadline) break;
      itemsSeen += 1;
      try {
        await eraseRow(row, ctx);
      } catch (error) {
        await fail(
          row.kind === "echo" ? "echo" : "moment",
          row.sourceId,
          error,
        );
      }
    }

    // Accounts.
    const users = (await User.find(accountFilter, {
      purgeAfter: 1,
      purgeStartedAt: 1,
      stubSeq: 1,
      deletedBatchId: 1,
      email: 1,
      avatar: 1,
    })
      .sort({ purgeAfter: 1, _id: 1 })
      .limit(PURGE.accountCap)
      .lean()) as AccountRow[];
    let accountsSeen = 0;
    for (const user of users) {
      if (Date.now() > deadline) break;
      accountsSeen += 1;
      try {
        await eraseAccount(user, ctx);
      } catch (error) {
        await fail("account", user._id, error);
      }
    }
    counts.left =
      Math.max(0, itemsDue - itemsSeen) +
      Math.max(0, accountsDue - accountsSeen);
    if (counts.failed > 0) status = "partial";
  } catch (error) {
    status = "failed";
    failure = errorName(error);
    console.error("purge run failed", failure);
  }

  const finishedAt = new Date();
  await PurgeRun.updateOne(
    { _id: run._id },
    { $set: { status, counts, finishedAt, ...(failure ? { failure } : {}) } },
  );
  await recordAuditBestEffort({
    actor: SYSTEM,
    kind: "purge.run",
    detail: `mode=${mode} status=${status} moments=${counts.moments} echoes=${counts.echoes} friendships=${counts.friendships} accounts=${counts.accounts} copies=${counts.restoredCopies} files=${counts.files} held=${counts.skippedHeld} notdue=${counts.notDue} left=${counts.left} failed=${counts.failed}`,
  });
  if (status !== "ok") await alertAdmins(run._id, mode, status, counts);
  return { status, mode, counts };
}

/** AC-12. One mail to every admin who has an address, at most once in 24 hours. Counts only. Never throws. */
async function alertAdmins(
  runId: Types.ObjectId,
  mode: PurgeMode,
  status: PurgeStatus,
  counts: PurgeCounts,
) {
  if (status !== "partial" && status !== "failed") return;
  try {
    const since = new Date(Date.now() - PURGE.alertEveryHours * HOUR);
    if (await PurgeRun.exists({ alertSentAt: { $gte: since } })) return;
    const admins = await Admin.find(
      { email: { $exists: true } },
      { email: 1 },
    ).lean();
    let sent = false;
    for (const admin of admins) {
      if (!admin.email) continue;
      try {
        await sendPurgeAlertEmail(admin.email, {
          mode,
          status,
          failed: counts.failed,
          left: counts.left,
        });
        sent = true;
      } catch {
        console.error("purge alert mail failed");
      }
    }
    if (sent)
      await PurgeRun.updateOne(
        { _id: runId },
        { $set: { alertSentAt: new Date() } },
      );
  } catch (error) {
    console.error("purge alert failed", errorName(error));
  }
}

// -- Admin reads ---------------------------------------------------------------------------------------------------

export type PurgeRunView = {
  id: string;
  mode: PurgeMode;
  status: PurgeStatus;
  startedAt: Date;
  finishedAt: Date | null;
  counts: PurgeCounts;
  failure: string | null;
};

/** AC-13. The newest runs. */
export async function lastPurgeRuns(
  actor: Actor,
  count: number = PURGE.runsShown,
): Promise<PurgeRunView[]> {
  requireAdminOnly(actor);
  await connectDb();
  const runs = await PurgeRun.find({})
    .sort({ startedAt: -1 })
    .limit(Math.min(Math.max(count, 1), 50))
    .lean();
  return runs.map((r) => ({
    id: r._id.toString(),
    mode: r.mode,
    status: r.status,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt ?? null,
    counts: { ...emptyCounts(), ...(r.counts ?? {}) },
    failure: r.failure ?? null,
  }));
}

export type PreviewRow = {
  kind: "moment" | "echo" | "account";
  /** The id of the page to open, or null when there is no page (a restored copy, an account row without a page). */
  id: string | null;
  href: string | null;
  dueAt: Date;
  state: "due" | "claimed" | "history" | "held";
};

export type PurgePreview = {
  items: PreviewRow[];
  accounts: PreviewRow[];
  dueItems: number;
  dueAccounts: number;
  held: number;
  waiting: number;
};

/** AC-13. What the next run would look at: no claim, no change. Kind, a link and the due date, never content. */
export async function previewPurge(
  actor: Actor,
  nowInput?: Date,
): Promise<PurgePreview> {
  requireAdminOnly(actor);
  await connectDb();
  const now = nowInput ?? new Date();
  const batchIds = await deletedBatchIds();
  const itemFilter = dueItemFilter(now, batchIds);
  const accountFilter = dueAccountFilter(now);
  const [dueItems, dueAccounts, waiting] = await Promise.all([
    DeletedItem.countDocuments(itemFilter),
    User.countDocuments(accountFilter),
    DeletedItem.countDocuments({ active: true, purgeAfter: { $gt: now } }),
  ]);
  const rows = (await DeletedItem.find(itemFilter)
    .sort({ purgeAfter: 1, _id: 1 })
    .limit(PURGE.itemCap)
    .lean()) as Row[];
  const heldFlags = await heldTargets(rows.map(asHeldInput));
  const users = await User.find(accountFilter, {
    purgeAfter: 1,
    purgeStartedAt: 1,
  })
    .sort({ purgeAfter: 1, _id: 1 })
    .limit(PURGE.accountCap)
    .lean();
  const userHeld = await heldTargets(
    users.map((u) => ({ kind: "user" as const, id: u._id })),
  );

  const items: PreviewRow[] = rows.map((row, i) => ({
    kind: row.kind === "echo" ? "echo" : "moment",
    id: row.sourceId.toString(),
    href: row.active
      ? `/admin/${row.kind === "echo" ? "echoes" : "moments"}/${row.sourceId}`
      : null,
    dueAt: row.purgeAfter,
    state: heldFlags[i]
      ? "held"
      : row.purgeStartedAt
        ? "claimed"
        : row.active
          ? "due"
          : "history",
  }));
  const accounts: PreviewRow[] = users.map((u, i) => ({
    kind: "account",
    id: u._id.toString(),
    href: `/admin/people/${u._id}`,
    dueAt: u.purgeAfter ?? now,
    state: userHeld[i] ? "held" : u.purgeStartedAt ? "claimed" : "due",
  }));
  const held =
    items.filter((r) => r.state === "held").length +
    accounts.filter((r) => r.state === "held").length;
  return { items, accounts, dueItems, dueAccounts, held, waiting };
}

export type PurgeProblem = "never" | "failed" | "partial" | "stale" | null;

/** AC-12. The reason for the home notice, or null when the last run is fine. */
export async function purgeHealth(
  actor: Actor,
  nowInput?: Date,
): Promise<{ problem: PurgeProblem; lastStartedAt: Date | null }> {
  requireAdminOnly(actor);
  await connectDb();
  const now = nowInput ?? new Date();
  const last = await PurgeRun.findOne({}).sort({ startedAt: -1 }).lean();
  if (!last) return { problem: "never", lastStartedAt: null };
  if (now.getTime() - last.startedAt.getTime() > PURGE.missingRunHours * HOUR)
    return { problem: "stale", lastStartedAt: last.startedAt };
  if (last.status === "failed")
    return { problem: "failed", lastStartedAt: last.startedAt };
  if (last.status === "partial")
    return { problem: "partial", lastStartedAt: last.startedAt };
  return { problem: null, lastStartedAt: last.startedAt };
}
