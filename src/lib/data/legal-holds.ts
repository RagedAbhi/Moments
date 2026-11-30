import "server-only";
import { Types, type Model } from "mongoose";
import { connectDb } from "@/lib/db";
import { Admin } from "@/models/admin";
import { AuthorityRequest } from "@/models/authority-request";
import { DeletedItem } from "@/models/deleted-item";
import { LegalHold } from "@/models/legal-hold";
import { User } from "@/models/user";
import { requireAdminOnly } from "./admin-console";
import { recordActionFailed, recordAudit } from "./audit";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError, isDataError } from "./errors";
import {
  EXTEND_MAX_YEARS,
  HOLD_PLACE_MIN_DAYS,
  HOLD_RELEASE_GRACE_DAYS,
  HOLDS_PER_REQUEST_MAX,
  NOTES_PER_REQUEST_MAX,
  REQUEST_LIMITS,
  REQUESTS_PAGE_SIZE,
  checkedText,
  isHoldTargetKind,
  parseRequestStatus,
  parseUtcDay,
  plusDays,
  startOfUtcDay,
  type HoldTargetKind,
} from "./hold-rules";
import { parseObjectId } from "./ids";
import { extendPurge, type Actor } from "./retention";
import { normalizeUsername } from "./rules";

export { heldTargets, isHeld, type HeldInput } from "./hold-check";

// Spec 0025. Authority requests and legal holds, admin only. Every change writes its audit line FIRST and stops when the
// line fails (AC-13). Lines hold ids and the admin's own reason, never request text, notes or contact details. Nothing
// here edits or deletes a request field, a note or a hold (a hold changes only by being released). No person facing code
// path imports this file or the two models (a walk test checks).

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const requestTarget = (id: Types.ObjectId) => ({ kind: "request", id }) as const;

const adminId = (actor: Actor): Types.ObjectId => {
  requireAdminOnly(actor);
  return actor.id as Types.ObjectId;
};

// -- Requests ------------------------------------------------------------------------------------------------------

export type RecordRequestInput = { reference: unknown; authority: unknown; receivedOn: unknown; summary: unknown; now?: Date };

/** AC-1. Saved as `open`. The audit line comes first and carries no typed text. */
export async function recordRequest(actor: Actor, input: RecordRequestInput): Promise<{ id: string }> {
  const by = adminId(actor);
  const reference = checkedText(input.reference, REQUEST_LIMITS.referenceMax);
  const authority = checkedText(input.authority, REQUEST_LIMITS.authorityMax);
  const summary = checkedText(input.summary, REQUEST_LIMITS.summaryMax);
  const receivedOn = parseUtcDay(input.receivedOn);
  const now = input.now ?? new Date();
  if (!reference || !authority || !summary || !receivedOn) throw new DataError("INVALID_INPUT");
  if (receivedOn.getTime() > startOfUtcDay(now).getTime()) throw new DataError("INVALID_INPUT", "FUTURE_DAY");
  await connectDb();

  const _id = new Types.ObjectId();
  await recordAudit({ actor, kind: "request.recorded", target: requestTarget(_id) });
  await AuthorityRequest.create({
    _id,
    reference,
    authority,
    receivedOn,
    summary,
    status: "open",
    notes: [],
    createdAt: now,
    createdBy: by,
  });
  return { id: _id.toString() };
}

/** AC-2. Dated notes on an open or a closed request, up to 50. The text is never logged. */
export async function addRequestNote(actor: Actor, requestId: string, text: unknown): Promise<void> {
  const by = adminId(actor);
  const note = checkedText(text, REQUEST_LIMITS.noteMax);
  if (!note) throw new DataError("INVALID_INPUT");
  const id = parseObjectId(requestId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();

  const request = await AuthorityRequest.findById(id, { notes: 1 }).lean();
  if (!request) throw new DataError("NOT_FOUND");
  if ((request.notes?.length ?? 0) >= NOTES_PER_REQUEST_MAX) throw new DataError("LIMIT_REACHED");
  const line = await recordAudit({ actor, kind: "request.noted", target: requestTarget(id) });
  const done = await AuthorityRequest.updateOne(
    { _id: id, [`notes.${NOTES_PER_REQUEST_MAX - 1}`]: { $exists: false } },
    { $push: { notes: { at: new Date(), by, text: note } } },
  );
  if (done.matchedCount === 0) {
    await recordActionFailed(actor, line.seq, requestTarget(id), []);
    throw new DataError("LIMIT_REACHED");
  }
}

/** AC-9. Only when no hold is active. Needs a note, kept as a note on the request (not counted in the 50). */
export async function closeRequest(actor: Actor, requestId: string, text: unknown): Promise<void> {
  const by = adminId(actor);
  const note = checkedText(text, REQUEST_LIMITS.noteMax);
  if (!note) throw new DataError("INVALID_INPUT");
  const id = parseObjectId(requestId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();

  const request = await AuthorityRequest.findById(id, { status: 1 }).lean();
  if (!request) throw new DataError("NOT_FOUND");
  if (request.status === "closed") throw new DataError("ALREADY_DONE");
  if (await LegalHold.exists({ requestId: id, active: true })) throw new DataError("HOLDS_ACTIVE");

  const line = await recordAudit({ actor, kind: "request.closed", target: requestTarget(id) });
  const now = new Date();
  const done = await AuthorityRequest.updateOne(
    { _id: id, status: "open" },
    { $set: { status: "closed", closedAt: now, closedBy: by }, $push: { notes: { at: now, by, text: note } } },
  );
  if (done.matchedCount === 0) {
    await recordActionFailed(actor, line.seq, requestTarget(id), []);
    throw new DataError("ALREADY_DONE");
  }
}

export type RequestRow = {
  id: string;
  reference: string;
  authority: string;
  receivedOn: Date;
  status: "open" | "closed";
  createdAt: Date;
  activeHolds: number;
};
export type RequestPage = { rows: RequestRow[]; next: string | null; notice: string | null };

/** AC-15. Filter All, Open, Closed; search by reference or authority; 25 rows with a cursor. A bad cursor gives a notice. */
export async function listRequests(
  actor: Actor,
  filter: { status?: string; q?: string; after?: string },
): Promise<RequestPage> {
  requireAdminOnly(actor);
  await connectDb();
  const status = parseRequestStatus(filter.status);
  const q = (typeof filter.q === "string" ? filter.q.trim() : "").slice(0, REQUEST_LIMITS.searchMax);
  const and: Record<string, unknown>[] = [];
  if (status !== "all") and.push({ status });
  if (q) {
    const pattern = new RegExp(escapeRegex(q), "i");
    and.push({ $or: [{ reference: pattern }, { authority: pattern }] });
  }
  if (filter.after) {
    try {
      const after = decodeCursor(filter.after);
      and.push({ $or: [{ createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $lt: after.id } }] });
    } catch (error) {
      if (isDataError(error, "INVALID_CURSOR")) return { rows: [], next: null, notice: "That page is not valid." };
      throw error;
    }
  }
  const found = await AuthorityRequest.find(and.length ? { $and: and } : {}, {
    reference: 1,
    authority: 1,
    receivedOn: 1,
    status: 1,
    createdAt: 1,
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(REQUESTS_PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, REQUESTS_PAGE_SIZE);
  const counts = await LegalHold.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { requestId: { $in: page.map((r) => r._id) }, active: true } },
    { $group: { _id: "$requestId", n: { $sum: 1 } } },
  ]);
  const byRequest = new Map(counts.map((c) => [c._id.toString(), c.n]));
  const last = page[page.length - 1];
  return {
    rows: page.map((r) => ({
      id: r._id.toString(),
      reference: r.reference,
      authority: r.authority,
      receivedOn: r.receivedOn,
      status: r.status,
      createdAt: r.createdAt,
      activeHolds: byRequest.get(r._id.toString()) ?? 0,
    })),
    next: found.length > REQUESTS_PAGE_SIZE && last ? encodeCursor(last.createdAt, last._id) : null,
    notice: null,
  };
}

export type HoldView = {
  id: string;
  requestId: string;
  targetKind: HoldTargetKind;
  /** The item's own id (a person's id for an account). */
  targetId: string;
  /** The page the target lives on. */
  href: string;
  /** Short text so the admin knows what it is (a username for an account). */
  label: string;
  reason: string;
  placedAt: Date;
  placedBy: string;
  active: boolean;
  releasedAt: Date | null;
  releasedBy: string | null;
  releaseReason: string | null;
};

export type RequestDetail = {
  id: string;
  reference: string;
  authority: string;
  receivedOn: Date;
  summary: string;
  status: "open" | "closed";
  createdAt: Date;
  createdBy: string;
  closedAt: Date | null;
  closedBy: string | null;
  notes: { at: Date; by: string; text: string }[];
  holds: HoldView[];
};

async function adminNameMap(ids: Iterable<unknown>): Promise<Map<string, string>> {
  const unique = [...new Set([...ids].filter(Boolean).map(String))].map((v) => parseObjectId(v)).filter((v): v is Types.ObjectId => v !== null);
  if (unique.length === 0) return new Map();
  const admins = await Admin.find({ _id: { $in: unique } }, { username: 1 }).lean();
  return new Map(admins.map((a) => [a._id.toString(), a.username]));
}

const pageFor = (kind: HoldTargetKind, id: string) =>
  kind === "account" ? `/admin/people/${id}` : kind === "echo" ? `/admin/echoes/${id}` : `/admin/moments/${id}`;

type HoldLean = {
  _id: Types.ObjectId;
  requestId: Types.ObjectId;
  targetKind: HoldTargetKind;
  targetId: Types.ObjectId;
  archiveId?: Types.ObjectId | null;
  reason: string;
  placedAt: Date;
  placedBy: Types.ObjectId;
  active?: boolean | null;
  releasedAt?: Date | null;
  releasedBy?: Types.ObjectId | null;
  releaseReason?: string | null;
};

async function toHoldViews(holds: HoldLean[]): Promise<HoldView[]> {
  if (holds.length === 0) return [];
  const admins = await adminNameMap(holds.flatMap((h) => [h.placedBy, h.releasedBy]));
  const accountIds = holds.filter((h) => h.targetKind === "account").map((h) => h.targetId);
  // deleted:ok a held account is a deleted account
  const users = accountIds.length ? await User.find({ _id: { $in: accountIds } }, { username: 1 }).lean() : [];
  const names = new Map(users.map((u) => [u._id.toString(), `@${u.username}`]));
  const archiveIds = holds.filter((h) => h.archiveId).map((h) => h.archiveId as Types.ObjectId);
  const rows = archiveIds.length
    ? await DeletedItem.find({ _id: { $in: archiveIds } }, { "snapshot.moment.title": 1, "snapshot.echo.text": 1 }).lean()
    : [];
  const snippets = new Map(
    rows.map((r) => {
      const snap = (r as unknown as { snapshot?: unknown }).snapshot as { moment?: { title?: string }; echo?: { text?: string } } | undefined;
      return [r._id.toString(), (snap?.moment?.title ?? snap?.echo?.text ?? "").slice(0, 60)];
    }),
  );
  return holds.map((h) => ({
    id: h._id.toString(),
    requestId: h.requestId.toString(),
    targetKind: h.targetKind,
    targetId: h.targetId.toString(),
    href: pageFor(h.targetKind, h.targetId.toString()),
    label:
      h.targetKind === "account"
        ? (names.get(h.targetId.toString()) ?? "Account (gone)")
        : snippets.get(h.archiveId?.toString() ?? "") || `${h.targetKind === "echo" ? "Echo" : "Moment"} ${h.targetId}`,
    reason: h.reason,
    placedAt: h.placedAt,
    placedBy: admins.get(h.placedBy.toString()) ?? "unknown",
    active: h.active === true,
    releasedAt: h.releasedAt ?? null,
    releasedBy: h.releasedBy ? (admins.get(h.releasedBy.toString()) ?? "unknown") : null,
    releaseReason: h.releaseReason ?? null,
  }));
}

/** AC-15. One request with its notes and every hold on it, active or released. */
export async function getRequest(actor: Actor, requestId: string): Promise<RequestDetail> {
  requireAdminOnly(actor);
  const id = parseObjectId(requestId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const request = await AuthorityRequest.findById(id).lean();
  if (!request) throw new DataError("NOT_FOUND");
  const holds = (await LegalHold.find({ requestId: id }).sort({ placedAt: -1, _id: -1 }).lean()) as unknown as HoldLean[];
  const admins = await adminNameMap([request.createdBy, request.closedBy, ...request.notes.map((n) => n.by)]);
  return {
    id: id.toString(),
    reference: request.reference,
    authority: request.authority,
    receivedOn: request.receivedOn,
    summary: request.summary,
    status: request.status,
    createdAt: request.createdAt,
    createdBy: admins.get(request.createdBy.toString()) ?? "unknown",
    closedAt: request.closedAt ?? null,
    closedBy: request.closedBy ? (admins.get(request.closedBy.toString()) ?? "unknown") : null,
    notes: request.notes.map((n) => ({ at: n.at, by: admins.get(n.by.toString()) ?? "unknown", text: n.text })),
    holds: await toHoldViews(holds),
  };
}

// -- Purge dates ---------------------------------------------------------------------------------------------------

/**
 * Moves `purgeAfter` later, never earlier, on every row the filter matches whose date is before `to`, and appends one
 * extension entry per row (`from` is that row's own old date). Returns how many rows moved.
 */
async function raiseDates(
  model: Model<never>,
  field: "extensions" | "purgeExtensions",
  filter: Record<string, unknown>,
  to: Date,
  note: string,
  actor: Actor,
  now: Date,
): Promise<number> {
  const entry = { at: now, by: { kind: actor.kind, id: actor.id }, note: { $literal: note }, from: "$purgeAfter", to };
  // Spec 0026 AC-7: a row the purge has claimed is never moved.
  const result = await (model as unknown as Model<Record<string, unknown>>).updateMany({ ...filter, purgeAfter: { $lt: to }, purgeStartedAt: { $exists: false } }, [
    { $set: { [field]: { $concatArrays: [{ $ifNull: [`$${field}`, []] }, [entry]] }, purgeAfter: to } },
  ] as never, { updatePipeline: true } as never);
  return result.modifiedCount;
}

/** The rows a hold on this target keeps: the archive row, or the `User` row plus every active row of the deletion. */
async function raiseForHold(hold: { targetKind: HoldTargetKind; targetId: Types.ObjectId; archiveId?: Types.ObjectId | null; batchId?: Types.ObjectId | null }, to: Date, note: string, actor: Actor, now: Date) {
  if (hold.targetKind === "account") {
    await raiseDates(User as never, "purgeExtensions", { _id: hold.targetId, deletedAt: { $exists: true } }, to, note, actor, now);
    if (hold.batchId) await raiseDates(DeletedItem as never, "extensions", { batchId: hold.batchId, active: true }, to, note, actor, now);
  } else if (hold.archiveId) {
    await raiseDates(DeletedItem as never, "extensions", { _id: hold.archiveId, active: true }, to, note, actor, now);
  }
}

// -- Holds ---------------------------------------------------------------------------------------------------------

export type PlaceHoldInput = {
  requestId: string;
  targetKind: unknown;
  /** The item's own id (Moment or Echo id), or the username for an account. */
  target: unknown;
  reason: unknown;
  now?: Date;
};

type FoundTarget = {
  /** Spec 0026 AC-7: the purge has claimed it, or it is already erased. */
  claimed?: boolean;
  targetId: Types.ObjectId;
  archiveId?: Types.ObjectId;
  batchId?: Types.ObjectId;
  subjectIds: Types.ObjectId[];
};

async function findTarget(kind: HoldTargetKind, target: unknown): Promise<FoundTarget | null> {
  if (typeof target !== "string") return null;
  if (kind === "account") {
    const username = normalizeUsername(target);
    if (!username) return null;
    // deleted:ok a hold is placed on a deleted account, so the person is found among all accounts
    const user = await User.findOne({ username }, { deletedAt: 1, deletedBatchId: 1, purgeStartedAt: 1, purgedAt: 1 }).lean();
    if (!user?.deletedAt || !user.deletedBatchId) return null;
    const claimed = Boolean(user.purgeStartedAt || user.purgedAt) || Boolean(await DeletedItem.exists({ batchId: user.deletedBatchId, purgeStartedAt: { $exists: true } }));
    return { targetId: user._id, batchId: user.deletedBatchId, subjectIds: [user._id], claimed };
  }
  const sourceId = parseObjectId(target.trim());
  if (!sourceId) return null;
  const row = await DeletedItem.findOne({ kind, sourceId, active: true }, { subjectIds: 1, purgeStartedAt: 1 }).lean();
  return row ? { targetId: sourceId, archiveId: row._id, subjectIds: row.subjectIds, claimed: Boolean(row.purgeStartedAt) } : null;
}

/** AC-3, AC-4. Places a hold under an open request and raises the held dates to at least now plus 30 days. */
export async function placeHold(actor: Actor, input: PlaceHoldInput): Promise<{ holdId: string }> {
  const by = adminId(actor);
  const reason = checkedText(input.reason, REQUEST_LIMITS.reasonMax);
  if (!reason || !isHoldTargetKind(input.targetKind)) throw new DataError("INVALID_INPUT");
  const kind = input.targetKind;
  const requestId = parseObjectId(input.requestId);
  if (!requestId) throw new DataError("NOT_FOUND");
  await connectDb();

  const request = await AuthorityRequest.findById(requestId, { status: 1 }).lean();
  if (!request) throw new DataError("NOT_FOUND");
  if (request.status === "closed") throw new DataError("ALREADY_DONE", "REQUEST_CLOSED");
  const found = await findTarget(kind, input.target);
  if (!found) throw new DataError("NOT_FOUND");
  if (found.claimed) throw new DataError("BEING_ERASED");
  if (await LegalHold.exists({ requestId, targetKind: kind, targetId: found.targetId, active: true }))
    throw new DataError("ALREADY_DONE");
  if ((await LegalHold.countDocuments({ requestId })) >= HOLDS_PER_REQUEST_MAX) throw new DataError("LIMIT_REACHED");

  const _id = new Types.ObjectId();
  const now = input.now ?? new Date();
  const target = { kind, id: found.targetId } as const;
  const line = await recordAudit({
    actor,
    kind: "hold.placed",
    target,
    subjectIds: found.subjectIds,
    reason,
    detail: `request=${requestId} hold=${_id}`,
  });
  try {
    await LegalHold.create({
      _id,
      requestId,
      targetKind: kind,
      targetId: found.targetId,
      ...(found.archiveId ? { archiveId: found.archiveId } : {}),
      ...(found.batchId ? { batchId: found.batchId } : {}),
      reason,
      placedAt: now,
      placedBy: by,
      active: true,
    });
  } catch (error) {
    await recordActionFailed(actor, line.seq, target, found.subjectIds);
    if ((error as { code?: number }).code === 11000) throw new DataError("ALREADY_DONE");
    throw error;
  }

  // The dates first, so a purge that already read its list erases nothing (its delete needs purgeAfter <= now).
  await raiseForHold({ targetKind: kind, ...found }, plusDays(now, HOLD_PLACE_MIN_DAYS), "Hold placed", actor, now);

  // The target may have been restored, or the request closed, while this ran: then the hold is undone (released).
  const [stillThere, stillOpen] = await Promise.all([findTarget(kind, input.target), AuthorityRequest.exists({ _id: requestId, status: "open" })]);
  // Spec 0026 AC-7: the purge may have claimed it meanwhile. The hold is undone and the admin is told, never left half placed.
  if (stillThere?.claimed) {
    await LegalHold.updateOne(
      { _id, active: true },
      { $unset: { active: 1 }, $set: { releasedAt: new Date(), releasedBy: by, releaseReason: "Undone: the item was being erased." } },
    );
    await recordActionFailed(actor, line.seq, target, found.subjectIds);
    throw new DataError("BEING_ERASED");
  }
  if (!stillThere || !stillOpen) {
    await LegalHold.updateOne(
      { _id, active: true },
      { $unset: { active: 1 }, $set: { releasedAt: new Date(), releasedBy: by, releaseReason: "Undone: the target or the request changed while placing." } },
    );
    await recordActionFailed(actor, line.seq, target, found.subjectIds);
    throw new DataError(stillThere ? "ALREADY_DONE" : "NOT_FOUND");
  }
  return { holdId: _id.toString() };
}

/** AC-6. Releases with a reason; the held dates become the later of now and release plus 30 days. A double press changes nothing. */
export async function releaseHold(actor: Actor, holdId: string, reasonText: unknown, nowInput?: Date): Promise<void> {
  const by = adminId(actor);
  const reason = checkedText(reasonText, REQUEST_LIMITS.reasonMax);
  if (!reason) throw new DataError("INVALID_INPUT");
  const id = parseObjectId(holdId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();

  const hold = await LegalHold.findById(id).lean();
  if (!hold) throw new DataError("NOT_FOUND");
  if (!hold.active) throw new DataError("ALREADY_DONE");
  const subjectIds =
    hold.targetKind === "account"
      ? [hold.targetId]
      : ((await DeletedItem.findById(hold.archiveId ?? null, { subjectIds: 1 }).lean())?.subjectIds ?? []);
  const target = { kind: hold.targetKind, id: hold.targetId } as const;
  const line = await recordAudit({
    actor,
    kind: "hold.released",
    target,
    subjectIds,
    reason,
    detail: `request=${hold.requestId} hold=${id}`,
  });
  const now = nowInput ?? new Date();
  const done = await LegalHold.updateOne(
    { _id: id, active: true },
    { $unset: { active: 1 }, $set: { releasedAt: now, releasedBy: by, releaseReason: reason } },
  );
  if (done.matchedCount === 0) {
    await recordActionFailed(actor, line.seq, target, subjectIds);
    throw new DataError("ALREADY_DONE");
  }
  await raiseForHold(hold as never, plusDays(now, HOLD_RELEASE_GRACE_DAYS), "Hold released", actor, now);
}

/** Every hold ever placed on one target, newest first, for the Legal hold block on its page. */
export async function holdsFor(actor: Actor, kind: HoldTargetKind, id: string): Promise<(HoldView & { reference: string; requestStatus: "open" | "closed" })[]> {
  requireAdminOnly(actor);
  const targetId = parseObjectId(id);
  if (!targetId) return [];
  await connectDb();
  const holds = (await LegalHold.find({ targetKind: kind, targetId }).sort({ placedAt: -1, _id: -1 }).lean()) as unknown as HoldLean[];
  const requests = await AuthorityRequest.find({ _id: { $in: holds.map((h) => h.requestId) } }, { reference: 1, status: 1 }).lean();
  const byId = new Map(requests.map((r) => [r._id.toString(), r]));
  const views = await toHoldViews(holds);
  return views.map((v) => ({
    ...v,
    reference: byId.get(v.requestId)?.reference ?? "(unknown)",
    requestStatus: byId.get(v.requestId)?.status ?? "closed",
  }));
}

/** Open requests that can take a new hold, for the Place hold form on an item page. */
export async function openRequestChoices(actor: Actor): Promise<{ id: string; label: string }[]> {
  requireAdminOnly(actor);
  await connectDb();
  const rows = await AuthorityRequest.find({ status: "open" }, { reference: 1, authority: 1 }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
  return rows.map((r) => ({ id: r._id.toString(), label: `${r.reference} · ${r.authority}`.slice(0, 80) }));
}

// -- Extend --------------------------------------------------------------------------------------------------------

/** AC-8. The typed day, 00:00 UTC, must be later than today and within 5 years. Returns null when it is not. */
export function checkExtendDay(value: unknown, now = new Date()): Date | null {
  const day = parseUtcDay(value);
  if (!day) return null;
  const ceiling = new Date(now);
  ceiling.setUTCFullYear(ceiling.getUTCFullYear() + EXTEND_MAX_YEARS);
  if (day.getTime() > startOfUtcDay(ceiling).getTime()) return null;
  if (day.getTime() <= startOfUtcDay(now).getTime()) return null;
  return day;
}

/** AC-8. Moves a deleted Moment's or Echo's purge date with `extendPurge` (which writes `retention.extended` first). */
export async function extendItem(actor: Actor, kind: "moment" | "echo", id: string, day: unknown, noteText: unknown): Promise<void> {
  requireAdminOnly(actor);
  const note = checkedText(noteText, REQUEST_LIMITS.reasonMax);
  if (!note) throw new DataError("INVALID_INPUT");
  const date = checkExtendDay(day);
  if (!date) throw new DataError("INVALID_DATE");
  const sourceId = parseObjectId(id);
  if (!sourceId) throw new DataError("NOT_FOUND");
  await connectDb();
  const row = await DeletedItem.findOne({ kind, sourceId, active: true }, { _id: 1, purgeStartedAt: 1 }).lean();
  if (!row) throw new DataError("NOT_FOUND");
  if (row.purgeStartedAt) throw new DataError("BEING_ERASED");
  await extendPurge(actor, row._id.toString(), date, note);
}

/**
 * AC-8. Moves a deleted account's date and every active archive row of that deletion. Rows already later are left as
 * they are; refused only when the account's own date is already at or past the new day. Returns how many rows moved.
 */
export async function extendAccount(actor: Actor, userId: string, day: unknown, noteText: unknown): Promise<{ moved: number }> {
  requireAdminOnly(actor);
  const note = checkedText(noteText, REQUEST_LIMITS.reasonMax);
  if (!note) throw new DataError("INVALID_INPUT");
  const date = checkExtendDay(day);
  if (!date) throw new DataError("INVALID_DATE");
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  // deleted:ok the account being extended is a deleted account
  const user = await User.findById(id, { deletedAt: 1, purgeAfter: 1, deletedBatchId: 1, purgeStartedAt: 1, purgedAt: 1 }).lean();
  if (user?.purgeStartedAt || user?.purgedAt) throw new DataError("BEING_ERASED");
  if (!user?.deletedAt || !user.purgeAfter) throw new DataError("NOT_FOUND");
  if (user.purgeAfter.getTime() >= date.getTime()) throw new DataError("INVALID_DATE");

  const target = { kind: "account", id } as const;
  const dayText = (d: Date) => d.toISOString().slice(0, 10);
  const line = await recordAudit({
    actor,
    kind: "retention.extended",
    target,
    subjectIds: [id],
    reason: note,
    detail: `from=${dayText(user.purgeAfter)} to=${dayText(date)} account=${id}`,
  });
  const now = new Date();
  let moved = await raiseDates(User as never, "purgeExtensions", { _id: id, deletedAt: { $exists: true } }, date, note, actor, now);
  if (user.deletedBatchId) moved += await raiseDates(DeletedItem as never, "extensions", { batchId: user.deletedBatchId, active: true }, date, note, actor, now);
  if (moved === 0) {
    await recordActionFailed(actor, line.seq, target, [id]);
    throw new DataError("INVALID_DATE");
  }
  return { moved };
}
