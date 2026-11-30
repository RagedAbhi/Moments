import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { signedAdminPhotoUrl } from "@/lib/storage";
import { Admin } from "@/models/admin";
import { AuditEvent } from "@/models/audit-event";
import { AuthorityRequest } from "@/models/authority-request";
import { DeletedItem } from "@/models/deleted-item";
import { Echo } from "@/models/echo";
import { Friendship } from "@/models/friendship";
import { Invite } from "@/models/invite";
import { Keepsake } from "@/models/keepsake";
import { LegalHold } from "@/models/legal-hold";
import { Moment } from "@/models/moment";
import { User } from "@/models/user";
import {
  ADMIN,
  ADMIN_REASON_TYPE_WORDS,
  DELETED_REASON_WORDS,
  isAdminReasonType,
} from "./admin-rules";
import { dayStart, requireReason, searchAudit, type AuditRow } from "./audit";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError, isDataError } from "./errors";
import { heldTargets } from "./hold-check";
import { parseObjectId } from "./ids";
import {
  archiveEcho,
  archiveMoment,
  getDeleted,
  restoreDeleted,
  type Actor,
  type DeletedSummary,
} from "./retention";
import { normalizeUsername } from "./rules";

// Spec 0024. Everything the admin console reads or changes. Reads only, apart from `adminDelete` and `adminRestore`,
// which call the archive and restore functions of spec 0021. Nothing here edits a Moment, an Echo, a photo or a person
// (AC-13, a walk test checks). Lists are always paginated, and bad input gives an empty list and a notice (AC-16).

const DAY_MS = 24 * 60 * 60 * 1000;
const SNIPPET = 60;

/** AC-1. Only an admin. The `requireAdmin` in retention.ts also lets `system` through; this one does not. */
export function requireAdminOnly(actor: Actor): void {
  if (actor.kind !== "admin" || !actor.id) throw new DataError("NOT_FOUND");
}

// -- Small helpers ------------------------------------------------------------------------------------------------

export type ConsoleStatus = "all" | "live" | "deleted";
export const parseStatus = (value: unknown): ConsoleStatus =>
  value === "live" || value === "deleted" ? value : "all";

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const clipSearch = (text: unknown) =>
  (typeof text === "string" ? text.trim() : "").slice(0, ADMIN.searchMax);
const snippet = (text: unknown) => {
  const value = typeof text === "string" ? text.trim() : "";
  return value.length > SNIPPET ? `${value.slice(0, SNIPPET)}…` : value;
};

/** "Days left" is derived at read time: rounded up, never below 0. */
export const daysLeft = (purgeAfter: Date, now = new Date()) =>
  Math.max(0, Math.ceil((purgeAfter.getTime() - now.getTime()) / DAY_MS));

export type PersonRef = {
  id: string;
  username: string;
  displayName: string;
  deleted: boolean;
};

type UserLite = {
  _id: Types.ObjectId;
  username: string;
  displayName: string;
  deletedAt?: Date;
};

async function peopleByIds(
  ids: Iterable<unknown>,
): Promise<Map<string, PersonRef>> {
  const unique = [...new Set([...ids].filter(Boolean).map(String))]
    .map((id) => parseObjectId(id))
    .filter((id): id is Types.ObjectId => id !== null);
  const map = new Map<string, PersonRef>();
  if (unique.length === 0) return map;
  // deleted:ok the admin sees every person, deleted accounts included, and marks them
  const users = (await User.find(
    { _id: { $in: unique } },
    { username: 1, displayName: 1, deletedAt: 1 },
  ).lean()) as unknown as UserLite[];
  for (const u of users)
    map.set(u._id.toString(), {
      id: u._id.toString(),
      username: u.username,
      displayName: u.displayName,
      deleted: Boolean(u.deletedAt),
    });
  return map;
}

const unknownPerson = (id: string): PersonRef => ({
  id,
  username: "unknown",
  displayName: "Unknown",
  deleted: true,
});

async function adminNames(
  ids: Iterable<unknown>,
): Promise<Map<string, string>> {
  const unique = [...new Set([...ids].filter(Boolean).map(String))]
    .map((id) => parseObjectId(id))
    .filter((id): id is Types.ObjectId => id !== null);
  if (unique.length === 0) return new Map();
  const admins = await Admin.find(
    { _id: { $in: unique } },
    { username: 1 },
  ).lean();
  return new Map(admins.map((a) => [a._id.toString(), a.username]));
}

export type DeletedBanner = {
  archiveId: string;
  deletedAt: Date;
  deletedBy: string;
  reasonWords: string;
  reasonType: string | null;
  note: string | null;
  purgeAfter: Date;
  daysLeft: number;
  extensions: { at: Date; by: string; note: string; from: Date; to: Date }[];
};

async function toBanner(summary: DeletedSummary): Promise<DeletedBanner> {
  const personIds = [
    summary.deletedBy.id,
    ...summary.extensions.map((e) => e.by.id),
  ];
  const [people, admins] = await Promise.all([
    peopleByIds(personIds),
    adminNames(personIds),
  ]);
  const who = (by: { kind: string; id: string | null }) => {
    if (by.kind === "system" || !by.id) return "the system";
    if (by.kind === "admin") return `admin ${admins.get(by.id) ?? "unknown"}`;
    const p = people.get(by.id);
    return p ? `${p.displayName} (@${p.username})` : "a person";
  };
  return {
    archiveId: summary.id,
    deletedAt: summary.deletedAt,
    deletedBy: who(summary.deletedBy),
    reasonWords: DELETED_REASON_WORDS[summary.reason] ?? summary.reason,
    reasonType: summary.adminReasonType
      ? ((ADMIN_REASON_TYPE_WORDS as Record<string, string>)[
          summary.adminReasonType
        ] ?? summary.adminReasonType)
      : null,
    note: summary.reasonNote,
    purgeAfter: summary.purgeAfter,
    daysLeft: daysLeft(summary.purgeAfter),
    extensions: summary.extensions.map((e) => ({
      at: e.at,
      by: who(e.by),
      note: e.note,
      from: e.from,
      to: e.to,
    })),
  };
}

// -- Lists of Moments and Echoes ----------------------------------------------------------------------------------

export type ItemFilter = {
  author?: string;
  from?: string;
  to?: string;
  status?: string;
  id?: string;
  after?: string;
};

export type ItemRow = {
  kind: "moment" | "echo";
  /** The item's own id: the address of its detail page. */
  id: string;
  deleted: boolean;
  /** Made time for a live item, deleted time for a deleted one. */
  at: Date;
  snippet: string;
  author: PersonRef;
  /** An Echo's Moment. */
  momentId: string | null;
  /** Spec 0025 AC-15. True while a legal hold covers this deleted item. Only the admin console reads it. */
  held: boolean;
  banner: {
    deletedBy: string;
    reasonWords: string;
    reasonType: string | null;
    daysLeft: number;
  } | null;
};

export type ItemPage = {
  rows: ItemRow[];
  next: string | null;
  notice: string | null;
};

type Sortable = { at: Date; key: string; row: ItemRow };

const noRows = (notice: string): ItemPage => ({ rows: [], next: null, notice });

/**
 * AC-4, AC-5. Live and archived items in one list, ordered by "when it last changed" with a two source merge: each
 * side gives up to 26 rows older than the cursor, they are merged by (time, id), 25 are kept.
 */
async function listItems(
  actor: Actor,
  kind: "moment" | "echo",
  filter: ItemFilter,
): Promise<ItemPage> {
  requireAdminOnly(actor);
  await connectDb();
  const status = parseStatus(filter.status);
  const size = ADMIN.consolePageSize;

  // Filters: each one that is present and bad gives a notice, never an error.
  let authorId: Types.ObjectId | null = null;
  const authorText = clipSearch(filter.author);
  if (authorText) {
    // deleted:ok archived items belong to deleted accounts, so the author is found among all accounts
    const user = await User.findOne(
      { username: normalizeUsername(authorText) },
      { _id: 1 },
    ).lean();
    if (!user) return noRows("No person with that username.");
    authorId = user._id;
  }
  const range: { $gte?: Date; $lt?: Date } = {};
  if (filter.from) {
    const from = dayStart(filter.from.trim());
    if (!from) return noRows("Dates look like 2026-11-26.");
    range.$gte = from;
  }
  if (filter.to) {
    const to = dayStart(filter.to.trim());
    if (!to) return noRows("Dates look like 2026-11-26.");
    range.$lt = new Date(to.getTime() + DAY_MS);
  }
  let exactId: Types.ObjectId | null = null;
  if (filter.id?.trim()) {
    exactId = parseObjectId(filter.id.trim());
    if (!exactId) return noRows("That id is not valid.");
  }
  let after: { createdAt: Date; id: Types.ObjectId } | null = null;
  if (filter.after) {
    try {
      after = decodeCursor(filter.after);
    } catch (error) {
      if (isDataError(error, "INVALID_CURSOR"))
        return noRows("That page is not valid.");
      throw error;
    }
  }

  const timeCondition = (field: string) => {
    const and: Record<string, unknown>[] = [];
    if (Object.keys(range).length > 0) and.push({ [field]: range });
    if (after)
      and.push({
        $or: [
          { [field]: { $lt: after.createdAt } },
          { [field]: after.createdAt, _id: { $lt: after.id } },
        ],
      });
    return and;
  };

  const found: Sortable[] = [];
  const authors: unknown[] = [];

  if (status !== "deleted") {
    const Model = kind === "moment" ? Moment : Echo;
    const query: Record<string, unknown> = {};
    if (authorId) query.authorId = authorId;
    if (exactId) query._id = exactId;
    const and = timeCondition("createdAt");
    if (and.length > 0) query.$and = and;
    const projection =
      kind === "moment"
        ? { title: 1, story: 1, authorId: 1, createdAt: 1 }
        : { text: 1, authorId: 1, momentId: 1, createdAt: 1 };
    const rows = (await (Model as typeof Moment)
      .find(query, projection)
      .sort({ createdAt: -1, _id: -1 })
      .limit(size + 1)
      .lean()) as unknown as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any -- two models share one reader
    for (const r of rows) {
      authors.push(r.authorId);
      found.push({
        at: r.createdAt,
        key: r._id.toString(),
        row: {
          kind,
          id: r._id.toString(),
          deleted: false,
          at: r.createdAt,
          snippet:
            kind === "moment"
              ? snippet(r.title) || snippet(r.story)
              : snippet(r.text),
          author: unknownPerson(String(r.authorId)),
          momentId: kind === "echo" ? String(r.momentId) : null,
          held: false,
          banner: null,
        },
      });
    }
  }

  const archiveSummaries = new Map<string, DeletedSummary>();
  if (status !== "live") {
    const query: Record<string, unknown> = { kind, active: true };
    if (authorId) query.ownerId = authorId;
    if (exactId) query.sourceId = exactId;
    const and = timeCondition("deletedAt");
    if (and.length > 0) query.$and = and;
    const projection =
      kind === "moment"
        ? { "snapshot.moment.title": 1, "snapshot.moment.story": 1 }
        : { "snapshot.echo.text": 1 };
    const rows = (await DeletedItem.find(query, {
      kind: 1,
      sourceId: 1,
      ownerId: 1,
      momentId: 1,
      batchId: 1,
      deletedAt: 1,
      deletedBy: 1,
      reason: 1,
      reasonNote: 1,
      adminReasonType: 1,
      purgeAfter: 1,
      extensions: 1,
      ...projection,
    })
      .sort({ deletedAt: -1, _id: -1 })
      .limit(size + 1)
      .lean()) as unknown as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any -- partial archive rows
    for (const r of rows) {
      authors.push(r.ownerId);
      const text =
        kind === "moment"
          ? snippet(r.snapshot?.moment?.title) ||
            snippet(r.snapshot?.moment?.story)
          : snippet(r.snapshot?.echo?.text);
      archiveSummaries.set(r._id.toString(), {
        id: r._id.toString(),
        kind,
        sourceId: r.sourceId.toString(),
        ownerId: r.ownerId.toString(),
        momentId: r.momentId?.toString() ?? null,
        deletedAt: r.deletedAt,
        deletedBy: {
          kind: r.deletedBy.kind,
          id: r.deletedBy.id?.toString() ?? null,
        },
        reason: r.reason,
        reasonNote: r.reasonNote ?? null,
        adminReasonType: r.adminReasonType ?? null,
        extensions: [],
        batchId: r.batchId?.toString() ?? null,
        purgeAfter: r.purgeAfter,
        restoredAt: null,
      });
      found.push({
        at: r.deletedAt,
        key: r._id.toString(),
        row: {
          kind,
          id: r.sourceId.toString(),
          deleted: true,
          at: r.deletedAt,
          snippet: text,
          author: unknownPerson(String(r.ownerId)),
          momentId: r.momentId?.toString() ?? null,
          held: false,
          banner: null,
        },
      });
    }
  }

  found.sort(
    (a, b) =>
      b.at.getTime() - a.at.getTime() ||
      (a.key < b.key ? 1 : a.key > b.key ? -1 : 0),
  );
  const page = found.slice(0, size);
  const more = found.length > size;

  const [people, admins] = await Promise.all([
    peopleByIds([
      ...authors,
      ...[...archiveSummaries.values()].map((s) => s.deletedBy.id),
    ]),
    adminNames([...archiveSummaries.values()].map((s) => s.deletedBy.id)),
  ]);
  for (const entry of page) {
    const ownerKey = entry.row.author.id;
    entry.row.author = people.get(ownerKey) ?? entry.row.author;
    const summary = archiveSummaries.get(entry.key);
    if (summary) {
      const by = summary.deletedBy;
      const who =
        by.kind === "system" || !by.id
          ? "the system"
          : by.kind === "admin"
            ? `admin ${admins.get(by.id) ?? "unknown"}`
            : (people.get(by.id)?.displayName ?? "a person");
      entry.row.banner = {
        deletedBy: who,
        reasonWords: DELETED_REASON_WORDS[summary.reason] ?? summary.reason,
        reasonType: summary.adminReasonType
          ? ((ADMIN_REASON_TYPE_WORDS as Record<string, string>)[
              summary.adminReasonType
            ] ?? null)
          : null,
        daysLeft: daysLeft(summary.purgeAfter),
      };
    }
  }
  // Spec 0025 AC-15. The Held label, asked for this page's deleted rows only.
  const deletedEntries = page.filter((entry) => archiveSummaries.has(entry.key));
  const heldFlags = await heldTargets(
    deletedEntries.map((entry) => {
      const summary = archiveSummaries.get(entry.key) as DeletedSummary;
      return { kind, sourceId: summary.sourceId, batchId: summary.batchId, momentId: summary.momentId };
    }),
  );
  deletedEntries.forEach((entry, i) => {
    entry.row.held = heldFlags[i] ?? false;
  });
  const last = page[page.length - 1];
  return {
    rows: page.map((entry) => entry.row),
    next:
      more && last ? encodeCursor(last.at, new Types.ObjectId(last.key)) : null,
    notice: page.length === 0 ? "Nothing matches." : null,
  };
}

export const listMoments = (actor: Actor, filter: ItemFilter) =>
  listItems(actor, "moment", filter);
export const listEchoes = (actor: Actor, filter: ItemFilter) =>
  listItems(actor, "echo", filter);

// -- Detail pages -------------------------------------------------------------------------------------------------

export type Photo = {
  id: string;
  thumbUrl: string;
  fullUrl: string;
  caption: string | null;
  width: number;
  height: number;
};

type KeepsakeLite = {
  _id: Types.ObjectId;
  echoId?: Types.ObjectId | null;
  key: string;
  thumbKey: string;
  caption?: string;
  width: number;
  height: number;
};

async function toPhoto(k: KeepsakeLite): Promise<Photo> {
  const [thumbUrl, fullUrl] = await Promise.all([
    signedAdminPhotoUrl(k.thumbKey),
    signedAdminPhotoUrl(k.key),
  ]);
  return {
    id: k._id.toString(),
    thumbUrl,
    fullUrl,
    caption: k.caption ?? null,
    width: k.width,
    height: k.height,
  };
}

export type EchoView = {
  id: string;
  text: string;
  author: PersonRef;
  madeAt: Date;
  mentions: PersonRef[];
  photos: Photo[];
};

export type RemovedEcho = {
  archiveId: string;
  echoId: string;
  snippet: string;
  deletedAt: Date;
};

export type MomentDetail = {
  id: string;
  /** Null while live. */
  banner: DeletedBanner | null;
  title: string;
  story: string;
  eventDate: string;
  place: string | null;
  madeAt: Date;
  author: PersonRef;
  companions: PersonRef[];
  pendingTags: number;
  pendingInvites: number;
  likes: number;
  photos: Photo[];
  echoes: EchoView[];
  removedEchoes: RemovedEcho[];
  history: AuditRow[];
};

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- live and archived copies share one shape

const ids = (list: unknown): unknown[] => (Array.isArray(list) ? list : []);

async function buildEchoViews(
  echoes: Doc[],
  keepsakes: KeepsakeLite[],
): Promise<EchoView[]> {
  const people = await peopleByIds(
    echoes.flatMap((e) => [e.authorId, ...ids(e.mentionIds)]),
  );
  const ordered = [...echoes].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() ||
      (a._id.toString() < b._id.toString() ? -1 : 1),
  );
  return Promise.all(
    ordered.map(async (e) => {
      const own = keepsakes.filter(
        (k) => k.echoId?.toString() === e._id.toString(),
      );
      return {
        id: e._id.toString(),
        text: e.text as string,
        author:
          people.get(String(e.authorId)) ?? unknownPerson(String(e.authorId)),
        madeAt: e.createdAt as Date,
        mentions: ids(e.mentionIds).map(
          (m) => people.get(String(m)) ?? unknownPerson(String(m)),
        ),
        photos: await Promise.all(own.map(toPhoto)),
      };
    }),
  );
}

const history = async (id: string): Promise<AuditRow[]> =>
  (await searchAudit({ item: id })).rows.slice(0, 20);

/**
 * AC-7, AC-9, AC-12. One Moment, live or deleted. A deleted one is read through `getDeleted`, which writes the
 * `admin.viewed` line first (fail closed). A live one writes no line.
 */
export async function getMomentDetail(
  actor: Actor,
  id: string,
): Promise<MomentDetail> {
  requireAdminOnly(actor);
  const momentId = parseObjectId(id);
  if (!momentId) throw new DataError("NOT_FOUND");
  await connectDb();

  let moment: Doc | null;
  let echoes: Doc[];
  let keepsakes: KeepsakeLite[];
  let banner: DeletedBanner | null = null;
  let removedEchoes: RemovedEcho[] = [];

  const live = (await Moment.findById(momentId).lean()) as Doc | null;
  if (live) {
    moment = live;
    echoes = (await Echo.find({ momentId }).lean()) as Doc[];
    keepsakes = (await Keepsake.find({
      momentId,
    }).lean()) as unknown as KeepsakeLite[];
  } else {
    const row = await DeletedItem.findOne(
      { kind: "moment", sourceId: momentId, active: true },
      { _id: 1 },
    ).lean();
    if (!row) throw new DataError("NOT_FOUND");
    const full = await getDeleted(actor, row._id.toString());
    const snap = (full.snapshot ?? {}) as {
      moment?: Doc;
      echoes?: Doc[];
      keepsakes?: KeepsakeLite[];
    };
    if (!snap.moment) throw new DataError("NOT_FOUND");
    moment = snap.moment;
    echoes = snap.echoes ?? [];
    keepsakes = snap.keepsakes ?? [];
    banner = await toBanner(full);
    // Echoes deleted on their own before the Moment was are not in its snapshot.
    const separate = await DeletedItem.find(
      { kind: "echo", momentId, active: true },
      { sourceId: 1, deletedAt: 1, "snapshot.echo.text": 1 },
    )
      .sort({ deletedAt: -1, _id: -1 })
      .limit(50)
      .lean();
    removedEchoes = separate.map((r) => ({
      archiveId: r._id.toString(),
      echoId: r.sourceId.toString(),
      snippet: snippet(
        ((r as unknown as Doc).snapshot as Doc | undefined)?.echo?.text,
      ),
      deletedAt: r.deletedAt,
    }));
  }

  const people = await peopleByIds([
    moment.authorId,
    ...ids(moment.companionIds),
  ]);
  const momentPhotos = keepsakes.filter((k) => !k.echoId);
  const [echoViews, photos, trail] = await Promise.all([
    buildEchoViews(echoes, keepsakes),
    Promise.all(momentPhotos.map(toPhoto)),
    history(momentId.toString()),
  ]);

  return {
    id: momentId.toString(),
    banner,
    title: (moment.title as string | undefined) ?? "",
    story: (moment.story as string | undefined) ?? "",
    eventDate: moment.eventDate as string,
    place: (moment.place as string | undefined) ?? null,
    madeAt: moment.createdAt as Date,
    author:
      people.get(String(moment.authorId)) ??
      unknownPerson(String(moment.authorId)),
    companions: ids(moment.companionIds).map(
      (c) => people.get(String(c)) ?? unknownPerson(String(c)),
    ),
    pendingTags: ids(moment.pendingCompanionIds).length,
    pendingInvites: ids(moment.pendingInviteIds).length,
    likes: ids(moment.likedByIds).length,
    photos,
    echoes: echoViews,
    removedEchoes,
    history: trail,
  };
}

export type EchoDetail = {
  id: string;
  banner: DeletedBanner | null;
  text: string;
  author: PersonRef;
  momentId: string;
  madeAt: Date;
  mentions: PersonRef[];
  /** How many people liked it. A number only: who liked it is not shown. */
  likes: number;
  photos: Photo[];
  history: AuditRow[];
};

/**
 * AC-8. One Echo. Live, or deleted as its own archive row. An Echo deleted together with its Moment has no row of its
 * own: the answer says which Moment page holds it.
 */
export async function getEchoDetail(
  actor: Actor,
  id: string,
): Promise<{ redirectToMoment: string } | { detail: EchoDetail }> {
  requireAdminOnly(actor);
  const echoId = parseObjectId(id);
  if (!echoId) throw new DataError("NOT_FOUND");
  await connectDb();

  let echo: Doc | null;
  let keepsakes: KeepsakeLite[];
  let banner: DeletedBanner | null = null;

  const live = (await Echo.findById(echoId).lean()) as Doc | null;
  if (live) {
    echo = live;
    keepsakes = (await Keepsake.find({
      echoId,
    }).lean()) as unknown as KeepsakeLite[];
  } else {
    const row = await DeletedItem.findOne(
      { kind: "echo", sourceId: echoId, active: true },
      { _id: 1 },
    ).lean();
    if (row) {
      const full = await getDeleted(actor, row._id.toString());
      const snap = (full.snapshot ?? {}) as {
        echo?: Doc;
        keepsakes?: KeepsakeLite[];
      };
      if (!snap.echo) throw new DataError("NOT_FOUND");
      echo = snap.echo;
      keepsakes = snap.keepsakes ?? [];
      banner = await toBanner(full);
    } else {
      // Deleted together with its Moment: find the archived Moment that holds it. Rare, so no index.
      const holder = await DeletedItem.findOne(
        { kind: "moment", active: true, "snapshot.echoes._id": echoId },
        { sourceId: 1 },
      ).lean();
      if (!holder) throw new DataError("NOT_FOUND");
      return { redirectToMoment: holder.sourceId.toString() };
    }
  }

  const people = await peopleByIds([echo.authorId, ...ids(echo.mentionIds)]);
  const [photos, trail] = await Promise.all([
    Promise.all(keepsakes.map(toPhoto)),
    history(echoId.toString()),
  ]);
  return {
    detail: {
      id: echoId.toString(),
      banner,
      text: echo.text as string,
      author:
        people.get(String(echo.authorId)) ??
        unknownPerson(String(echo.authorId)),
      momentId: String(echo.momentId),
      madeAt: echo.createdAt as Date,
      mentions: ids(echo.mentionIds).map(
        (m) => people.get(String(m)) ?? unknownPerson(String(m)),
      ),
      likes: ids(echo.likedByIds).length,
      photos,
      history: trail,
    },
  };
}

// -- People -------------------------------------------------------------------------------------------------------

export type PersonFilter = { q?: string; status?: string; after?: string };

export type PersonRow = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  joinedAt: Date;
  lastSeenAt: Date | null;
  deleted: { at: Date; daysLeft: number } | null;
  /** Spec 0025 AC-15: a deleted account under an active legal hold. */
  held: boolean;
  /** Spec 0026 AC-14: the date the account was erased by the purge. Then there is no name, username or email. */
  purgedAt: Date | null;
};

export type PersonPage = {
  rows: PersonRow[];
  next: string | null;
  notice: string | null;
};

/** AC-3. Accounts still waiting for email confirmation (`pendingUntil` set) are left out. */
export async function listPeople(
  actor: Actor,
  filter: PersonFilter,
): Promise<PersonPage> {
  requireAdminOnly(actor);
  await connectDb();
  const size = ADMIN.consolePageSize;
  const status = parseStatus(filter.status);
  const and: Record<string, unknown>[] = [{ pendingUntil: { $exists: false } }];
  const text = clipSearch(filter.q);
  if (text) {
    const pattern = new RegExp(escapeRegex(text), "i");
    and.push({
      $or: [
        { username: pattern },
        { displayName: pattern },
        { email: pattern },
      ],
    });
  }
  if (status === "live") and.push({ deletedAt: { $exists: false } });
  if (status === "deleted") and.push({ deletedAt: { $exists: true } });
  if (filter.after) {
    try {
      const after = decodeCursor(filter.after);
      and.push({
        $or: [
          { createdAt: { $lt: after.createdAt } },
          { createdAt: after.createdAt, _id: { $lt: after.id } },
        ],
      });
    } catch (error) {
      if (isDataError(error, "INVALID_CURSOR"))
        return { rows: [], next: null, notice: "That page is not valid." };
      throw error;
    }
  }
  // deleted:ok the admin lists every person, deleted accounts included, and marks them
  const found = await User.find(
    { $and: and },
    {
      username: 1,
      displayName: 1,
      email: 1,
      createdAt: 1,
      lastSeenAt: 1,
      deletedAt: 1,
      purgeAfter: 1,
      purgedAt: 1,
    },
  )
    .sort({ createdAt: -1, _id: -1 })
    .limit(size + 1)
    .lean();
  const page = found.slice(0, size);
  const last = page[page.length - 1];
  // Spec 0025 AC-15. The Held label, asked for the deleted accounts on this page only.
  const deletedUsers = page.filter((u) => u.deletedAt);
  const heldFlags = await heldTargets(deletedUsers.map((u) => ({ kind: "user" as const, id: u._id })));
  const heldIds = new Set(deletedUsers.filter((_, i) => heldFlags[i]).map((u) => u._id.toString()));
  return {
    rows: page.map((u) => ({
      id: u._id.toString(),
      username: u.username ?? "",
      displayName: u.displayName ?? "Erased account",
      email: u.email ?? null,
      purgedAt: u.purgedAt ?? null,
      joinedAt: u.createdAt,
      lastSeenAt: u.lastSeenAt ?? null,
      deleted: u.deletedAt
        ? {
            at: u.deletedAt,
            daysLeft: u.purgeAfter ? daysLeft(u.purgeAfter) : 0,
          }
        : null,
      held: heldIds.has(u._id.toString()),
    })),
    next:
      found.length > size && last
        ? encodeCursor(last.createdAt, last._id)
        : null,
    notice: page.length === 0 ? "Nothing matches." : null,
  };
}

export type SignInLine = { at: Date; ok: boolean };

/** AC-6. The 10 newest sign in and failed sign in lines for one person: time and result only. */
export async function recentSignIns(
  actor: Actor,
  userId: string,
): Promise<SignInLine[]> {
  requireAdminOnly(actor);
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const lines = await AuditEvent.find(
    { kind: { $in: ["user.sign_in", "user.sign_in_failed"] }, subjectIds: id },
    { at: 1, kind: 1 },
  )
    .sort({ seq: -1 })
    .limit(10)
    .lean();
  return lines.map((l) => ({ at: l.at, ok: l.kind === "user.sign_in" }));
}

export type PersonDetail = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  emailConfirmed: boolean;
  joinedAt: Date;
  lastSeenAt: Date | null;
  deleted: {
    at: Date;
    undoUntil: Date | null;
    purgeAfter: Date | null;
    daysLeft: number;
  } | null;
  counts: { moments: number; echoes: number; circle: number; invites: number };
  signIns: SignInLine[];
  /** Spec 0026 AC-14: the date the account was erased by the purge. */
  purgedAt: Date | null;
};

/** AC-6. Never selects the password hash, the session version or any token. */
export async function getPerson(
  actor: Actor,
  id: string,
): Promise<PersonDetail> {
  requireAdminOnly(actor);
  const userId = parseObjectId(id);
  if (!userId) throw new DataError("NOT_FOUND");
  await connectDb();
  // deleted:ok the admin opens any account, deleted ones included
  const user = await User.findOne(
    { _id: userId, pendingUntil: { $exists: false } },
    {
      username: 1,
      displayName: 1,
      email: 1,
      emailVerifiedAt: 1,
      createdAt: 1,
      lastSeenAt: 1,
      deletedAt: 1,
      undoUntil: 1,
      purgeAfter: 1,
      purgedAt: 1,
    },
  ).lean();
  if (!user) throw new DataError("NOT_FOUND");
  const [moments, echoes, circle, invites, signIns] = await Promise.all([
    Moment.countDocuments({ authorId: userId }),
    Echo.countDocuments({ authorId: userId }),
    // deleted:ok the count of accepted rows for this one person; rows of a deleted account are archived (spec 0021)
    Friendship.countDocuments({ userIds: userId, status: "accepted" }),
    Invite.countDocuments({ inviterId: userId }),
    recentSignIns(actor, id),
  ]);
  return {
    id: user._id.toString(),
    username: user.username ?? "",
    displayName: user.displayName ?? "Erased account",
    email: user.email ?? null,
    purgedAt: user.purgedAt ?? null,
    emailConfirmed: Boolean(user.emailVerifiedAt),
    joinedAt: user.createdAt,
    lastSeenAt: user.lastSeenAt ?? null,
    deleted: user.deletedAt
      ? {
          at: user.deletedAt,
          undoUntil: user.undoUntil ?? null,
          purgeAfter: user.purgeAfter ?? null,
          daysLeft: user.purgeAfter ? daysLeft(user.purgeAfter) : 0,
        }
      : null,
    counts: { moments, echoes, circle, invites },
    signIns,
  };
}

// -- Home ---------------------------------------------------------------------------------------------------------

export type ConsoleCounts = {
  people: number;
  deletedPeople: number;
  moments: number;
  echoes: number;
  openInvites: number;
  heldItems: number;
  /** Spec 0025 AC-15. Authority requests that are still open. */
  openRequests: number;
  /** Spec 0025 AC-15. Targets with at least one active legal hold. */
  legallyHeld: number;
};

/** AC-2. Counted live each time the home page opens. */
export async function consoleCounts(
  actor: Actor,
  now = new Date(),
): Promise<ConsoleCounts> {
  requireAdminOnly(actor);
  await connectDb();
  // deleted:ok the console counts live and deleted accounts apart
  const [people, deletedPeople, moments, echoes, openInvites, heldItems, openRequests, legalTargets] =
    await Promise.all([
      User.countDocuments({
        pendingUntil: { $exists: false },
        deletedAt: { $exists: false },
      }),
      User.countDocuments({
        pendingUntil: { $exists: false },
        deletedAt: { $exists: true },
      }),
      Moment.countDocuments({}),
      Echo.countDocuments({}),
      Invite.countDocuments({
        usedAt: { $exists: false },
        cancelledAt: { $exists: false },
        expiresAt: { $gt: now },
      }),
      DeletedItem.countDocuments({
        kind: { $in: ["moment", "echo"] },
        active: true,
      }),
      AuthorityRequest.countDocuments({ status: "open" }),
      LegalHold.distinct("targetId", { active: true }),
    ]);
  return { people, deletedPeople, moments, echoes, openInvites, heldItems, openRequests, legallyHeld: legalTargets.length };
}

export type PurgeSoon = {
  kind: "moment" | "echo" | "person";
  /** The id of the detail page: a Moment, an Echo or a person. */
  id: string;
  label: string;
  purgeAfter: Date;
  daysLeft: number;
};

/**
 * AC-2. Up to `limit` items whose purge date falls inside the next 30 days, soonest first. Archive rows made by an
 * account delete (they have a `batchId`) are left out: the account shows once, through its own purge date.
 */
export async function closeToPurge(
  actor: Actor,
  limit = 10,
  now = new Date(),
): Promise<PurgeSoon[]> {
  requireAdminOnly(actor);
  await connectDb();
  const horizon = new Date(now.getTime() + ADMIN.purgeSoonDays * DAY_MS);
  const [rows, accounts] = await Promise.all([
    DeletedItem.find(
      {
        kind: { $in: ["moment", "echo"] },
        active: true,
        batchId: { $exists: false },
        purgeAfter: { $lte: horizon },
      },
      { kind: 1, sourceId: 1, ownerId: 1, purgeAfter: 1 },
    )
      .sort({ purgeAfter: 1, _id: 1 })
      .limit(limit)
      .lean(),
    // deleted:ok these are the deleted accounts themselves
    User.find(
      {
        pendingUntil: { $exists: false },
        deletedAt: { $exists: true },
        purgeAfter: { $lte: horizon },
      },
      { username: 1, displayName: 1, purgeAfter: 1 },
    )
      .sort({ purgeAfter: 1, _id: 1 })
      .limit(limit)
      .lean(),
  ]);
  const people = await peopleByIds(rows.map((r) => r.ownerId));
  const items: PurgeSoon[] = [
    ...rows.map((r) => {
      const who = people.get(r.ownerId.toString());
      return {
        kind: r.kind as "moment" | "echo",
        id: r.sourceId.toString(),
        label: `${r.kind === "moment" ? "Moment" : "Echo"} by ${who ? `@${who.username}` : "someone"}`,
        purgeAfter: r.purgeAfter,
        daysLeft: daysLeft(r.purgeAfter, now),
      };
    }),
    ...accounts.map((u) => ({
      kind: "person" as const,
      id: u._id.toString(),
      label: `Account @${u.username}`,
      purgeAfter: u.purgeAfter as Date,
      daysLeft: daysLeft(u.purgeAfter as Date, now),
    })),
  ];
  return items
    .sort((a, b) => a.purgeAfter.getTime() - b.purgeAfter.getTime())
    .slice(0, limit);
}

// -- Changes (the only two) ---------------------------------------------------------------------------------------

/**
 * AC-10, AC-14. Deletes a live Moment or Echo into the archive with reason `admin`. The type and a written note are
 * required. An item that already has an active archive row (a person deleted it first, or this is a second press) is
 * `ALREADY_DELETED`, because the archive functions answer `true` for an existing row and cannot tell us.
 */
export async function adminDelete(
  actor: Actor,
  kind: "moment" | "echo",
  id: string,
  type: string,
  note: string,
): Promise<void> {
  requireAdminOnly(actor);
  if (!isAdminReasonType(type))
    throw new DataError("INVALID_INPUT", "Choose why it is being removed.");
  const reason = requireReason(note);
  const itemId = parseObjectId(id);
  if (!itemId) throw new DataError("NOT_FOUND");
  await connectDb();
  const existing = await DeletedItem.exists({
    kind,
    sourceId: itemId,
    active: true,
  });
  if (existing) throw new DataError("ALREADY_DELETED");
  const done =
    kind === "moment"
      ? await archiveMoment(itemId, actor, "admin", {
          note: reason,
          adminReasonType: type,
        })
      : await archiveEcho(itemId, actor, "admin", {
          note: reason,
          adminReasonType: type,
        });
  if (!done) throw new DataError("NOT_FOUND");
}

/** AC-11, AC-14. Restores one archived Moment or Echo with a written reason (`restoreDeleted` writes the audit line). */
export async function adminRestore(
  actor: Actor,
  archiveId: string,
  note: string,
): Promise<void> {
  requireAdminOnly(actor);
  await restoreDeleted(actor, archiveId, requireReason(note));
}
