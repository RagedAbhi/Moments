import "server-only";
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Admin } from "@/models/admin";
import { AuditEvent } from "@/models/audit-event";
import { AuthorityRequest } from "@/models/authority-request";
import { DeletedItem } from "@/models/deleted-item";
import { LegalHold } from "@/models/legal-hold";
import { User } from "@/models/user";
import { requireAdminOnly } from "./admin-console";
import { auditHead, recordAudit } from "./audit";
import { DataError } from "./errors";
import { EXPORT_AUDIT_LINES_MAX, EXPORT_MAX_BYTES, isHoldTargetKind, type HoldTargetKind } from "./hold-rules";
import { parseObjectId } from "./ids";
import type { Actor } from "./retention";

// Spec 0025 AC-10 to AC-12. One JSON file for one deleted Moment, Echo or account, or for everything under one request.
// It is built in memory by one converter (ObjectId to hex text, Date to ISO UTC, keys sorted), so the same data gives the
// same bytes. It holds photo records, never photo files, and never request notes. Nothing is stored on the server; the
// fingerprint (SHA 256 of the exact UTF 8 bytes) comes back to the page and goes into the `export.made` line.

export type ExportResult = { filename: string; json: string; sha256: string; bytes: number };

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- snapshots are untyped copies

// -- The one converter -----------------------------------------------------------------------------------------------

/** Plain data in a fixed shape: ObjectId to hex text, Date to ISO UTC, object keys sorted, `undefined` dropped. */
function canonical(value: unknown): unknown {
  if (value === null || value === undefined) return value === undefined ? undefined : null;
  if (value instanceof Types.ObjectId) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => canonical(v) ?? null);
  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const converted = canonical(source[key]);
      if (converted !== undefined) out[key] = converted;
    }
    return out;
  }
  return value;
}

// -- Lookups ---------------------------------------------------------------------------------------------------------

type PersonRef = { id: string; username: string | null; displayName: string | null };

async function people(ids: Iterable<unknown>): Promise<Map<string, PersonRef>> {
  const unique = [...new Set([...ids].filter(Boolean).map(String))].map((v) => parseObjectId(v)).filter((v): v is Types.ObjectId => v !== null);
  const map = new Map<string, PersonRef>();
  if (unique.length === 0) return map;
  // deleted:ok the export names every person, deleted accounts included
  const users = await User.find({ _id: { $in: unique } }, { username: 1, displayName: 1 }).lean();
  for (const u of users) map.set(u._id.toString(), { id: u._id.toString(), username: u.username, displayName: u.displayName });
  return map;
}

const ref = (map: Map<string, PersonRef>, id: unknown): PersonRef =>
  map.get(String(id)) ?? { id: String(id), username: null, displayName: null };

async function adminNames(ids: Iterable<unknown>): Promise<Map<string, string>> {
  const unique = [...new Set([...ids].filter(Boolean).map(String))].map((v) => parseObjectId(v)).filter((v): v is Types.ObjectId => v !== null);
  if (unique.length === 0) return new Map();
  const admins = await Admin.find({ _id: { $in: unique } }, { username: 1 }).lean();
  return new Map(admins.map((a) => [a._id.toString(), a.username]));
}

type ArchiveLean = Doc & { _id: Types.ObjectId };

/** The deletion history of one item: every archive row with its id, newest last, restored ones marked. */
async function historyOf(rows: ArchiveLean[]) {
  const ids = rows.flatMap((r) => [r.deletedBy?.id, ...(r.extensions ?? []).map((e: Doc) => e.by?.id)]);
  const [users, admins] = await Promise.all([people(ids), adminNames(ids)]);
  const who = (by: Doc | undefined) => {
    if (!by || by.kind === "system" || !by.id) return { kind: by?.kind ?? "system", id: null, name: null };
    return { kind: by.kind, id: String(by.id), name: by.kind === "admin" ? (admins.get(String(by.id)) ?? null) : (users.get(String(by.id))?.username ?? null) };
  };
  return rows.map((r) => ({
    archiveId: r._id,
    deletedAt: r.deletedAt,
    deletedBy: who(r.deletedBy),
    reason: r.reason,
    type: r.adminReasonType ?? null,
    note: r.reasonNote ?? null,
    purgeAfter: r.purgeAfter,
    restored: Boolean(r.restoredAt),
    restoredAt: r.restoredAt ?? null,
    extensions: (r.extensions ?? []).map((e: Doc) => ({ at: e.at, by: who(e.by), note: e.note, from: e.from, to: e.to })),
  }));
}

/** The newest 1000 audit lines that match, with a `truncated` flag. */
async function auditLines(filter: Record<string, unknown>) {
  const found = await AuditEvent.find(filter).sort({ seq: -1 }).limit(EXPORT_AUDIT_LINES_MAX + 1).lean();
  return {
    truncated: found.length > EXPORT_AUDIT_LINES_MAX,
    lines: found.slice(0, EXPORT_AUDIT_LINES_MAX).map((l) => ({
      seq: l.seq,
      at: l.at,
      kind: l.kind,
      actor: { kind: l.actor?.kind ?? null, id: l.actor?.id ?? null, name: l.actor?.name ?? null },
      reason: l.reason ?? null,
      detail: l.detail ?? null,
      subjectIds: l.subjectIds,
    })),
  };
}

const photoRecords = (keepsakes: Doc[], uploaders: Map<string, PersonRef>) =>
  keepsakes.map((k) => ({
    key: k.key,
    thumbKey: k.thumbKey,
    bytes: k.bytes,
    width: k.width,
    height: k.height,
    caption: k.caption ?? null,
    echoId: k.echoId ?? null,
    uploader: ref(uploaders, k.uploaderId),
  }));

const echoRecord = (echo: Doc, map: Map<string, PersonRef>) => ({
  id: echo._id,
  text: echo.text,
  createdAt: echo.createdAt,
  author: ref(map, echo.authorId),
  mentions: (echo.mentionIds ?? []).map((m: unknown) => ref(map, m)),
});

// -- Items -----------------------------------------------------------------------------------------------------------

type ItemOut = Record<string, unknown> & { subjectIds?: Types.ObjectId[] };

async function momentItem(id: Types.ObjectId): Promise<ItemOut> {
  const rows = (await DeletedItem.find({ kind: "moment", sourceId: id }).sort({ deletedAt: 1, _id: 1 }).lean()) as unknown as ArchiveLean[];
  if (rows.length === 0) return { kind: "moment", id, missing: true };
  const snap = (rows[rows.length - 1].snapshot ?? {}) as { moment?: Doc; echoes?: Doc[]; keepsakes?: Doc[] };
  const moment = snap.moment ?? {};
  const echoes = snap.echoes ?? [];
  const keepsakes = snap.keepsakes ?? [];

  // Echoes deleted on their own, before or after: their own rows, with their own history.
  const echoRows = (await DeletedItem.find({ kind: "echo", momentId: id }).sort({ deletedAt: 1, _id: 1 }).lean()) as unknown as ArchiveLean[];
  const bySource = new Map<string, ArchiveLean[]>();
  for (const r of echoRows) bySource.set(r.sourceId.toString(), [...(bySource.get(r.sourceId.toString()) ?? []), r]);

  const lastEchoSnaps = [...bySource.values()].map((list) => (list[list.length - 1].snapshot ?? {}) as { echo?: Doc; keepsakes?: Doc[] });
  const everyone = await people([
    moment.authorId,
    ...(moment.companionIds ?? []),
    ...echoes.flatMap((e) => [e.authorId, ...(e.mentionIds ?? [])]),
    ...lastEchoSnaps.flatMap((s) => [s.echo?.authorId, ...(s.echo?.mentionIds ?? []), ...(s.keepsakes ?? []).map((k) => k.uploaderId)]),
    ...keepsakes.map((k) => k.uploaderId),
  ]);

  const removedEchoes = await Promise.all(
    [...bySource.entries()].map(async ([echoId, list]) => {
      const snapshot = (list[list.length - 1].snapshot ?? {}) as { echo?: Doc; keepsakes?: Doc[] };
      return {
        ...(snapshot.echo ? echoRecord(snapshot.echo, everyone) : { id: new Types.ObjectId(echoId) }),
        photos: photoRecords(snapshot.keepsakes ?? [], everyone),
        history: await historyOf(list),
      };
    }),
  );

  return {
    kind: "moment",
    id,
    missing: false,
    moment: {
      title: moment.title ?? "",
      story: moment.story ?? null,
      eventDate: moment.eventDate ?? null,
      place: moment.place ?? null,
      createdAt: moment.createdAt ?? null,
      author: ref(everyone, moment.authorId),
      companions: (moment.companionIds ?? []).map((c: unknown) => ref(everyone, c)),
    },
    echoes: echoes.map((e) => ({ ...echoRecord(e, everyone), photos: photoRecords(keepsakes.filter((k) => String(k.echoId) === String(e._id)), everyone) })),
    removedEchoes,
    photos: photoRecords(keepsakes.filter((k) => !k.echoId), everyone),
    history: await historyOf(rows),
    audit: await auditLines({ "target.id": id }),
    subjectIds: rows.flatMap((r) => r.subjectIds ?? []),
  };
}

async function echoItem(id: Types.ObjectId): Promise<ItemOut> {
  const rows = (await DeletedItem.find({ kind: "echo", sourceId: id }).sort({ deletedAt: 1, _id: 1 }).lean()) as unknown as ArchiveLean[];
  if (rows.length === 0) return { kind: "echo", id, missing: true };
  const snap = (rows[rows.length - 1].snapshot ?? {}) as { echo?: Doc; keepsakes?: Doc[] };
  const echo = snap.echo ?? { _id: id };
  const everyone = await people([echo.authorId, ...(echo.mentionIds ?? []), ...(snap.keepsakes ?? []).map((k) => k.uploaderId)]);
  return {
    kind: "echo",
    id,
    missing: false,
    momentId: rows[rows.length - 1].momentId ?? null,
    echo: echoRecord(echo, everyone),
    photos: photoRecords(snap.keepsakes ?? [], everyone),
    history: await historyOf(rows),
    audit: await auditLines({ "target.id": id }),
    subjectIds: rows.flatMap((r) => r.subjectIds ?? []),
  };
}

async function accountItem(id: Types.ObjectId): Promise<ItemOut> {
  // deleted:ok the export is about a deleted account
  const user = await User.findById(id, { username: 1, displayName: 1, email: 1, createdAt: 1, deletedAt: 1, undoUntil: 1, purgeAfter: 1, deletedBatchId: 1, purgeExtensions: 1 }).lean();
  if (!user) return { kind: "account", id, missing: true };
  const rows = user.deletedBatchId
    ? ((await DeletedItem.find({ batchId: user.deletedBatchId }).sort({ deletedAt: 1, _id: 1 }).lean()) as unknown as ArchiveLean[])
    : [];
  const items: ItemOut[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.kind}:${row.sourceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (row.kind === "moment") items.push(await momentItem(row.sourceId));
    else if (row.kind === "echo") items.push(await echoItem(row.sourceId));
    else {
      const pair = ((row.snapshot as Doc | undefined)?.userIds ?? []).map(String).find((u: string) => u !== id.toString());
      items.push({ kind: "friendship", id: row.sourceId, archiveId: row._id, deletedAt: row.deletedAt, purgeAfter: row.purgeAfter, otherPersonId: pair ?? null });
    }
  }
  return {
    kind: "account",
    id,
    missing: false,
    account: {
      id,
      username: user.username,
      displayName: user.displayName,
      email: user.email ?? null,
      joinedAt: user.createdAt ?? null,
      deletedAt: user.deletedAt ?? null,
      undoUntil: user.undoUntil ?? null,
      purgeAfter: user.purgeAfter ?? null,
      purgeExtensions: user.purgeExtensions ?? [],
    },
    items: items.map(stripSubjects),
    // Only lines whose target is the person's account, not every line that mentions them.
    audit: await auditLines({ "target.kind": "account", "target.id": id }),
    subjectIds: [id],
  };
}

const stripSubjects = (item: ItemOut): Record<string, unknown> => {
  const { subjectIds, ...rest } = item;
  void subjectIds;
  return rest;
};

const itemFor = (kind: HoldTargetKind, id: Types.ObjectId) => (kind === "moment" ? momentItem(id) : kind === "echo" ? echoItem(id) : accountItem(id));

// -- Finishing a file ------------------------------------------------------------------------------------------------

const day = (d: Date) => d.toISOString().slice(0, 10);

async function finish(
  actor: Actor,
  input: { kind: string; id: Types.ObjectId; request?: unknown; items: Record<string, unknown>[]; subjectIds: Types.ObjectId[]; target: { kind: "moment" | "echo" | "account" | "request"; id: Types.ObjectId }; extraDetail?: string },
): Promise<ExportResult> {
  const now = new Date();
  const madeBy = actor.id ? ((await Admin.findById(actor.id, { username: 1 }).lean())?.username ?? null) : null;
  // The head is read before the file is made and before the `export.made` line, so the file ties to the log as it stood.
  const head = await auditHead();
  const body: Record<string, unknown> = {
    exportVersion: 1,
    madeAt: now,
    madeBy,
    kind: input.kind,
    items: input.items,
    auditHead: head ? { seq: head.seq, hash: head.hash } : null,
  };
  if (input.request) body.request = input.request;
  const json = JSON.stringify(canonical(body), null, 2);
  const bytes = Buffer.byteLength(json, "utf8");
  if (bytes > EXPORT_MAX_BYTES) throw new DataError("TOO_LARGE");
  const sha256 = createHash("sha256").update(Buffer.from(json, "utf8")).digest("hex");

  // The line first; if it cannot be written nothing is returned (AUDIT_FAILED).
  await recordAudit({
    actor,
    kind: "export.made",
    target: input.target,
    subjectIds: input.subjectIds,
    detail: `sha256=${sha256} bytes=${bytes}${input.extraDetail ? ` ${input.extraDetail}` : ""}`,
  });
  return { filename: `moments-export-${input.kind}-${input.id}-${day(now)}.json`, json, sha256, bytes };
}

/** AC-10, AC-12. One deleted Moment, Echo or account. A target with no archive row and no account is NOT_FOUND. */
export async function exportItem(actor: Actor, kind: unknown, id: string): Promise<ExportResult> {
  requireAdminOnly(actor);
  if (!isHoldTargetKind(kind)) throw new DataError("NOT_FOUND");
  const targetId = parseObjectId(id);
  if (!targetId) throw new DataError("NOT_FOUND");
  await connectDb();
  const item = await itemFor(kind, targetId);
  if (item.missing) throw new DataError("NOT_FOUND");
  const { subjectIds = [], ...rest } = item;
  return finish(actor, { kind, id: targetId, items: [rest], subjectIds, target: { kind, id: targetId } });
}

/** AC-11, AC-12. A request, every hold on it (read once, at the start) and the item export of each held target. */
export async function exportRequest(actor: Actor, requestId: string): Promise<ExportResult> {
  requireAdminOnly(actor);
  const id = parseObjectId(requestId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const request = await AuthorityRequest.findById(id).lean();
  if (!request) throw new DataError("NOT_FOUND");
  const holds = await LegalHold.find({ requestId: id }).sort({ placedAt: 1, _id: 1 }).lean();
  const admins = await adminNames(holds.flatMap((h) => [h.placedBy, h.releasedBy]));

  const items: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const hold of holds) {
    const key = `${hold.targetKind}:${hold.targetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(stripSubjects(await itemFor(hold.targetKind, hold.targetId)));
  }
  return finish(actor, {
    kind: "request",
    id,
    request: {
      id,
      reference: request.reference,
      authority: request.authority,
      receivedOn: request.receivedOn,
      summary: request.summary,
      status: request.status,
      holds: holds.map((h) => ({
        id: h._id,
        targetKind: h.targetKind,
        targetId: h.targetId,
        active: h.active === true,
        placedAt: h.placedAt,
        placedBy: admins.get(h.placedBy.toString()) ?? null,
        reason: h.reason,
        releasedAt: h.releasedAt ?? null,
        releasedBy: h.releasedBy ? (admins.get(h.releasedBy.toString()) ?? null) : null,
        releaseReason: h.releaseReason ?? null,
      })),
    },
    items,
    subjectIds: [],
    target: { kind: "request", id },
    extraDetail: `holds=${holds.length}`,
  });
}
