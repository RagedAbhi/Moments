import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { deleteObjects } from "@/lib/storage";
import { Echo, type EchoDoc } from "@/models/echo";
import { Invite } from "@/models/invite";
import { Keepsake } from "@/models/keepsake";
import { Moment, type MomentDoc } from "@/models/moment";
import { User } from "@/models/user";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { personFrom, type PersonView } from "./friends";
import { parseObjectId } from "./ids";
import {
  assertObjectsMatch,
  insertKeepsakes,
  optionalText,
  toKeepsakeView,
  validateKeepsakes,
  type KeepsakeInput,
  type KeepsakeView,
} from "./keepsakes";
import { notify } from "./notify";
import { archiveMoment, hasActiveArchive } from "./retention";
import { LIMITS, isMomentKeepsakeKey, parseEventDate } from "./rules";
import { classifyTaggable } from "./tags";

export type { KeepsakeInput, KeepsakeView } from "./keepsakes";
export type { PersonView } from "./friends";

// Every function takes the viewer's id first. The caller reads it from the session
// (spec 0003); nothing here trusts an id that came from the browser for "who is asking".

export type MomentView = {
  id: string;
  title: string;
  story?: string;
  eventDate: string;
  place?: string;
  authorId: string;
  companions: PersonView[];
  /** People who liked it, newest like first (spec 0010). */
  likedBy: PersonView[];
  createdAt: Date;
  updatedAt?: Date;
  /** The Moment's own photos in the order they were saved. An Echo's photos come with the Echo. */
  keepsakes: KeepsakeView[];
};

export type EchoView = {
  id: string;
  author: PersonView;
  text: string;
  mentions: PersonView[];
  likedBy: PersonView[];
  keepsakes: KeepsakeView[];
  createdAt: Date;
};

/** `pendingPeople` is filled only for the author: the people they tagged who have not accepted yet. */
export type MomentDetail = MomentView & {
  echoes: EchoView[];
  pendingPeople: PersonView[];
};

export type EditableMoment = MomentView & {
  pendingPeople: PersonView[];
  pendingInviteCount: number;
};

export type PinMomentInput = {
  /** From `reserveMomentId`, so the photo keys could already contain it. */
  id: string;
  title: string;
  eventDate: string;
  story?: string;
  place?: string;
  /**
   * Friends and people the author has a pending request to. The author is always a Companion and
   * need not be listed. Friends become Companions; the others become pending tags.
   */
  companionIds?: string[];
  keepsakes?: KeepsakeInput[];
};

export type UpdateMomentInput = PinMomentInput;

/** The server creates the id before photos upload so storage keys can contain it. Nothing is stored yet. */
export function reserveMomentId(): string {
  return new Types.ObjectId().toString();
}

/**
 * AC-2, AC-3, AC-4, AC-17. Shares a new Moment for the viewer (spec 0006 "New Moment"). The author
 * is always a Companion. Every other tagged person must be an accepted friend (a Companion) or
 * someone the author has a pending request to (a pending tag, no access until they accept).
 */
export async function pinMoment(
  viewerId: string,
  input: PinMomentInput,
): Promise<MomentView> {
  const authorId = parseObjectId(viewerId);
  if (!authorId) throw new DataError("NOT_FOUND");

  const momentId = parseObjectId(input.id);
  if (!momentId)
    throw new DataError("INVALID_MOMENT", "Moment id is not valid.");

  const { title, story, place, date, keepsakes } = parseMomentFields(
    momentId,
    input,
  );

  await connectDb();
  const { companionIds, pendingCompanionIds } = await resolveTags(
    authorId,
    input.companionIds,
  );

  // Files first: refuse before writing anything if an upload is missing or the wrong size.
  await assertObjectsMatch(keepsakes);

  const now = new Date();

  // No transactions: if either write fails, undo exactly the rows this call wrote (by _id, never by momentId).
  // insertKeepsakes undoes its own rows when it fails.
  const keepsakeIds = await insertKeepsakes({
    momentId,
    echoId: null,
    uploaderId: authorId,
    keepsakes,
    createdAt: now,
  });
  try {
    await Moment.create({
      _id: momentId,
      title,
      story,
      eventDate: date.eventDate,
      eventSortKey: date.eventSortKey,
      place,
      authorId,
      companionIds,
      pendingCompanionIds,
      createdAt: now,
    });
  } catch (error) {
    await Keepsake.deleteMany({ _id: { $in: keepsakeIds } });
    // A taken _id means this id already belongs to a Moment.
    if (isDuplicateKey(error)) throw new DataError("MOMENT_EXISTS");
    throw error;
  }

  // AC-12: every Companion except the author is told they were tagged.
  await notify(
    companionIds
      .filter((id) => !id.equals(authorId))
      .map((recipientId) => ({
        recipientId,
        type: "tagged_companion" as const,
        actorId: authorId,
        momentId,
      })),
    now,
  );

  const [view] = await hydrate([(await Moment.findById(momentId).lean())!]);
  return view;
}

/**
 * Author-only read for the Edit Moment page. Refuses anyone else with NOT_FOUND and skips Echoes.
 */
export async function getEditableMoment(
  viewerId: string,
  momentId: string,
): Promise<EditableMoment> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await Moment.findOne({ _id: id, authorId: viewer }).lean();
  if (!moment) throw new DataError("NOT_FOUND");

  const [view] = await hydrate([moment]);
  const [pendingPeople, pendingInviteCount] = await Promise.all([
    namePeople(moment.pendingCompanionIds ?? []),
    (moment.pendingInviteIds?.length ?? 0) > 0
      ? Invite.countDocuments({
          _id: { $in: moment.pendingInviteIds },
          usedAt: null,
          cancelledAt: null,
          expiresAt: { $gt: new Date() },
        })
      : 0,
  ]);
  return { ...view, pendingPeople, pendingInviteCount };
}

/**
 * Author-only update of a posted Moment's title, caption, date, place, Companions and Keepsakes.
 * Anyone else or a missing Moment gets NOT_FOUND. Existing Companions who are no longer friends
 * stay allowed unless removed; newly tagged friends receive a `tagged_companion` notification.
 */
export async function updateMoment(
  viewerId: string,
  input: UpdateMomentInput,
): Promise<MomentView> {
  const authorId = parseObjectId(viewerId);
  const momentId = parseObjectId(input.id);
  if (!authorId || !momentId) throw new DataError("NOT_FOUND");

  const { title, story, place, date, keepsakes } = parseMomentFields(
    momentId,
    input,
  );

  await connectDb();
  const existing = await Moment.findOne({ _id: momentId, authorId }).lean();
  if (!existing) throw new DataError("NOT_FOUND");

  const existingCompanionSet = new Set(existing.companionIds.map(String));
  const { companionIds, pendingCompanionIds } = await resolveUpdateTags(
    authorId,
    existingCompanionSet,
    existing.pendingInviteIds ?? [],
    input.companionIds,
  );

  const existingKeepsakes = await Keepsake.find({ momentId, echoId: null })
    .sort({ _id: 1 })
    .lean();
  const existingByKey = new Map(existingKeepsakes.map((k) => [k.key, k]));
  const newKeepsakes: KeepsakeInput[] = [];
  for (const k of keepsakes) {
    const prev = existingByKey.get(k.key);
    if (prev) {
      if (
        prev.thumbKey !== k.thumbKey ||
        prev.width !== k.width ||
        prev.height !== k.height ||
        prev.bytes !== k.bytes
      ) {
        throw new DataError(
          "INVALID_KEEPSAKE",
          "A photo's key or size is not valid here.",
        );
      }
    } else {
      newKeepsakes.push(k);
    }
  }

  // Verify any newly added uploads before touching MongoDB.
  await assertObjectsMatch(newKeepsakes);

  const now = new Date();
  const prefixSame =
    keepsakes.length >= existingKeepsakes.length &&
    existingKeepsakes.every((ek, idx) => keepsakes[idx]?.key === ek.key);

  if (prefixSame) {
    await insertKeepsakes({
      momentId,
      echoId: null,
      uploaderId: authorId,
      keepsakes: newKeepsakes,
      createdAt: now,
    });
  } else {
    await Keepsake.deleteMany({
      _id: { $in: existingKeepsakes.map((k) => k._id) },
    });
    try {
      await insertKeepsakes({
        momentId,
        echoId: null,
        uploaderId: authorId,
        keepsakes,
        createdAt: now,
      });
    } catch (error) {
      if (existingKeepsakes.length > 0) {
        await Keepsake.collection
          .insertMany(existingKeepsakes as never)
          .catch(() => undefined);
      }
      throw error;
    }
  }

  const nextCompanionSet = new Set(companionIds.map(String));
  const nextLikedByIds = (existing.likedByIds ?? []).filter((id) =>
    nextCompanionSet.has(id.toString()),
  );
  const setFields: Record<string, unknown> = {
    title,
    eventDate: date.eventDate,
    eventSortKey: date.eventSortKey,
    companionIds,
    pendingCompanionIds,
    likedByIds: nextLikedByIds,
    updatedAt: now,
  };
  const unsetFields: Record<string, 1> = {};
  if (story !== undefined) setFields.story = story;
  else unsetFields.story = 1;
  if (place !== undefined) setFields.place = place;
  else unsetFields.place = 1;

  await Moment.updateOne(
    { _id: momentId, authorId },
    Object.keys(unsetFields).length > 0
      ? { $set: setFields, $unset: unsetFields }
      : { $set: setFields },
  );

  // Best-effort cleanup of storage objects for photos removed during edit.
  const keptKeys = new Set(keepsakes.map((k) => k.key));
  const removedKeys = existingKeepsakes
    .filter((ek) => !keptKeys.has(ek.key))
    .flatMap((ek) => [ek.key, ek.thumbKey]);
  if (removedKeys.length > 0) await deleteObjects(removedKeys);

  // Notify only newly added Companions (not existing ones or the author).
  const addedCompanions = companionIds.filter(
    (id) => !id.equals(authorId) && !existingCompanionSet.has(id.toString()),
  );
  if (addedCompanions.length > 0) {
    await notify(
      addedCompanions.map((recipientId) => ({
        recipientId,
        type: "tagged_companion" as const,
        actorId: authorId,
        momentId,
      })),
      now,
    );
  }

  const [view] = await hydrate([(await Moment.findById(momentId).lean())!]);
  return view;
}

/**
 * AC-2, AC-7. A person can read a Moment if they are a Companion, or are mentioned in one of its
 * Echoes. Anyone else gets NOT_FOUND, the same as for a Moment that does not exist.
 */
export async function getMoment(
  viewerId: string,
  momentId: string,
): Promise<MomentDetail> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await findReadableMoment(viewer, id);
  if (!moment) throw new DataError("NOT_FOUND");

  const [view] = await hydrate([moment]);
  const pendingPeople = moment.authorId.equals(viewer)
    ? await namePeople(moment.pendingCompanionIds ?? [])
    : [];
  return { ...view, echoes: await loadEchoes(moment._id), pendingPeople };
}

/**
 * The single access rule: a Companion, or someone mentioned in an Echo on this Moment.
 * Mention access is never stored on the Moment, so deleting an Echo removes it with no extra step.
 */
export async function findReadableMoment(
  viewer: Types.ObjectId,
  id: Types.ObjectId,
): Promise<MomentLean | null> {
  const asCompanion = await Moment.findOne({
    _id: id,
    companionIds: viewer,
  }).lean();
  if (asCompanion) return asCompanion;
  if (!(await Echo.exists({ momentId: id, mentionIds: viewer }))) return null;
  return Moment.findById(id).lean();
}

export type HearthPage = { moments: MomentView[]; nextCursor: string | null };

/** AC-8: Moments the viewer is a Companion in, newest pinned first, 20 per page, stable cursor. */
export async function listHearth(
  viewerId: string,
  cursor?: string | null,
  pageSize: number = LIMITS.hearthPageSize,
): Promise<HearthPage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  const filter = after
    ? {
        companionIds: viewer,
        $or: [
          { createdAt: { $lt: after.createdAt } },
          { createdAt: after.createdAt, _id: { $lt: after.id } },
        ],
      }
    : { companionIds: viewer };

  // One extra row tells us whether another page exists without a count query.
  const rows = await Moment.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(pageSize + 1)
    .lean();

  const page = rows.slice(0, pageSize);
  const last = page[page.length - 1];
  const hasMore = rows.length > pageSize;

  return {
    moments: await hydrate(page),
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last._id) : null,
  };
}

export type OnThisDayTile = {
  id: string;
  title: string;
  eventDate: string;
  /** Four digits, from the event date. */
  year: string;
  /** The first Keepsake's thumbnail key, to be signed by the caller. Null when the Moment has no photo. */
  thumbKey: string | null;
};

/**
 * Spec 0013 AC-11: Moments the viewer is a Companion in whose event date is a full date on this month and day
 * in an earlier year, latest year first, at most 8. Year only and month only dates never match. The month, day
 * and year are the viewer's own today, sent from the browser. The dates are exact strings built from the checked
 * integers, so nothing the caller sent reaches the query as a pattern.
 */
export async function listOnThisDay(
  viewerId: string,
  today: { month: number; day: number; year: number },
): Promise<OnThisDayTile[]> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const { month, day, year } = today;
  if (
    ![month, day, year].every(Number.isInteger) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    year < 1901 ||
    year > 2200
  ) {
    return [];
  }
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const dates: string[] = [];
  for (let y = year - 1; y >= 1900; y -= 1)
    dates.push(`${String(y).padStart(4, "0")}-${mm}-${dd}`);

  await connectDb();
  const rows = await Moment.find(
    { companionIds: viewer, eventDate: { $in: dates } },
    { title: 1, eventDate: 1 },
  )
    .sort({ eventSortKey: -1, _id: -1 })
    .limit(8)
    .lean();
  if (rows.length === 0) return [];

  const first = await Keepsake.aggregate<{
    _id: Types.ObjectId;
    thumbKey: string;
  }>([
    { $match: { momentId: { $in: rows.map((r) => r._id) }, echoId: null } },
    { $sort: { _id: 1 } },
    { $group: { _id: "$momentId", thumbKey: { $first: "$thumbKey" } } },
  ]);
  const thumbs = new Map(first.map((k) => [k._id.toString(), k.thumbKey]));

  return rows.map((r) => ({
    id: r._id.toString(),
    title: r.title,
    eventDate: r.eventDate,
    year: r.eventDate.slice(0, 4),
    thumbKey: thumbs.get(r._id.toString()) ?? null,
  }));
}

export type LifelineYear = { year: string; moments: MomentView[] };

/**
 * AC-9: Moments where both the viewer and the person are Companions, oldest to newest by
 * event date, grouped by year. For yourself it is all your Moments. A Moment dated only `1998`
 * sorts as the start of 1998 and sits under 1998. The year heading is the first four
 * characters of `eventDate`. The viewer is always in the filter, so this can never show a
 * Moment the viewer cannot read.
 */
export async function listLifeline(
  viewerId: string,
  personId: string,
): Promise<LifelineYear[]> {
  const viewer = parseObjectId(viewerId);
  const person = parseObjectId(personId);
  if (!viewer || !person) throw new DataError("NOT_FOUND");

  await connectDb();
  const both = viewer.equals(person) ? [viewer] : [viewer, person];
  const rows = await Moment.find({ companionIds: { $all: both } })
    .sort({ eventSortKey: 1, _id: 1 })
    .limit(LIMITS.lifelineMax)
    .lean();

  const groups: LifelineYear[] = [];
  for (const view of await hydrate(rows)) {
    const year = view.eventDate.slice(0, 4);
    const group = groups[groups.length - 1];
    if (group?.year === year) group.moments.push(view);
    else groups.push({ year, moments: [view] });
  }
  return groups;
}

/**
 * Spec 0021 AC-1, AC-3. Author only. Anyone else, or a missing Moment, gets NOT_FOUND. The Moment is copied into
 * the archive first (with its Echoes and Keepsake rows), then removed, so it disappears for everyone. Photo files
 * stay in storage. Running it again after a failure finishes the removal from the archive row.
 */
export async function deleteMoment(
  viewerId: string,
  momentId: string,
): Promise<void> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await Moment.findOne(
    { _id: id, authorId: viewer },
    { _id: 1 },
  ).lean();
  if (!moment && !(await hasActiveArchive("moment", id, viewer)))
    throw new DataError("NOT_FOUND");

  await archiveMoment(id, { kind: "user", id: viewer }, "author_delete");
}

// ---------------------------------------------------------------------------------------------

function parseMomentFields(
  momentId: Types.ObjectId,
  input: {
    title: string;
    eventDate: string;
    story?: string;
    place?: string;
    keepsakes?: KeepsakeInput[];
  },
) {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length > LIMITS.titleMax)
    throw new DataError("INVALID_MOMENT", "Title is too long.");

  const story = optionalText(
    input.story,
    LIMITS.storyMax,
    "story",
    "INVALID_MOMENT",
  );
  const place = optionalText(
    input.place,
    LIMITS.placeMax,
    "place",
    "INVALID_MOMENT",
  );

  const date =
    typeof input.eventDate === "string"
      ? parseEventDate(input.eventDate)
      : null;
  if (!date)
    throw new DataError("INVALID_MOMENT", "Event date is not a real date.");

  const keepsakes = validateKeepsakes(
    input.keepsakes ?? [],
    LIMITS.momentKeepsakesMax,
    (key) => isMomentKeepsakeKey(key, momentId.toString()),
  );

  // Spec 0014 AC-2: a Moment needs a photo, a title or a caption. A date or tagged people alone do not count.
  if (title === "" && !story && keepsakes.length === 0)
    throw new DataError(
      "MOMENT_EMPTY",
      "A Moment needs a photo, a title or a caption.",
    );

  return { title, story, place, date, keepsakes };
}

async function resolveUpdateTags(
  author: Types.ObjectId,
  existingCompanionSet: Set<string>,
  pendingInviteIds: Types.ObjectId[],
  requested: unknown,
): Promise<{
  companionIds: Types.ObjectId[];
  pendingCompanionIds: Types.ObjectId[];
}> {
  if (requested === undefined || requested === null)
    return { companionIds: [author], pendingCompanionIds: [] };
  if (!Array.isArray(requested))
    throw new DataError("INVALID_MOMENT", "Shared with must be a list.");

  const keptCompanions: Types.ObjectId[] = [];
  const seenKept = new Set<string>();
  const toClassify: unknown[] = [];

  for (const raw of requested) {
    const id = parseObjectId(raw);
    if (id && id.equals(author)) continue;
    if (id && existingCompanionSet.has(id.toString())) {
      if (!seenKept.has(id.toString())) {
        seenKept.add(id.toString());
        keptCompanions.push(id);
      }
    } else {
      toClassify.push(raw);
    }
  }

  const { companionIds: classified, pendingCompanionIds } = await resolveTags(
    author,
    toClassify,
  );
  const companionIds = [
    author,
    ...keptCompanions,
    ...classified.filter(
      (id) => !id.equals(author) && !seenKept.has(id.toString()),
    ),
  ];

  const liveInvites =
    pendingInviteIds.length > 0
      ? await Invite.countDocuments({
          _id: { $in: pendingInviteIds },
          usedAt: null,
          cancelledAt: null,
          expiresAt: { $gt: new Date() },
        })
      : 0;

  if (
    companionIds.length + pendingCompanionIds.length + liveInvites >
    LIMITS.companionsMax
  ) {
    throw new DataError(
      "INVALID_MOMENT",
      `A Moment has at most ${LIMITS.companionsMax} people in Shared with.`,
    );
  }

  return { companionIds, pendingCompanionIds };
}

/**
 * AC-4, AC-10. The author is always a Companion. Anyone else must be an accepted friend (becomes a
 * Companion) or someone the author has a pending request to (becomes a pending tag). Duplicates
 * collapse. The author plus both lists are capped at 30.
 */
async function resolveTags(
  author: Types.ObjectId,
  requested: unknown,
): Promise<{
  companionIds: Types.ObjectId[];
  pendingCompanionIds: Types.ObjectId[];
}> {
  if (requested === undefined || requested === null)
    return { companionIds: [author], pendingCompanionIds: [] };
  if (!Array.isArray(requested))
    throw new DataError("INVALID_MOMENT", "Shared with must be a list.");

  const sorted = await classifyTaggable(author.toString(), requested);
  if (sorted.invalid.length > 0) throw new DataError("NOT_A_FRIEND");
  if (
    sorted.friends.length + sorted.pending.length + 1 >
    LIMITS.companionsMax
  ) {
    throw new DataError(
      "INVALID_MOMENT",
      `A Moment has at most ${LIMITS.companionsMax} people in Shared with.`,
    );
  }
  const toIds = (list: string[]) => list.map((id) => new Types.ObjectId(id));
  return {
    companionIds: [author, ...toIds(sorted.friends)],
    pendingCompanionIds: toIds(sorted.pending),
  };
}

async function namePeople(ids: Types.ObjectId[]): Promise<PersonView[]> {
  if (ids.length === 0) return [];
  // deleted:ok names only: a deleted account is shown as Former member by personFrom (spec 0021 AC-9).
  const users = await User.find(
    { _id: { $in: ids } },
    { displayName: 1, deletedAt: 1 },
  ).lean();
  const byId = new Map(users.map((u) => [u._id.toString(), u]));
  return ids.map((id) => personFrom(id.toString(), byId.get(id.toString())));
}

/** A Moment's Echoes in order (or just one of them), each with its author, mentioned people and photos. */
export async function loadEchoes(
  momentId: Types.ObjectId,
  onlyEchoId?: Types.ObjectId,
): Promise<EchoView[]> {
  const echoes = await Echo.find(
    onlyEchoId ? { momentId, _id: onlyEchoId } : { momentId },
  )
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  if (echoes.length === 0) return [];

  const personIds = [
    ...new Set(
      echoes
        .flatMap((e) => [e.authorId, ...e.mentionIds, ...(e.likedByIds ?? [])])
        .map(String),
    ),
  ].map((id) => new Types.ObjectId(id));
  const [people, keepsakes] = await Promise.all([
    // deleted:ok names only: Echoes written by a deleted account stay, shown as Former member (spec 0021 AC-9).
    User.find(
      { _id: { $in: personIds } },
      { displayName: 1, deletedAt: 1 },
    ).lean(),
    Keepsake.find({ momentId, echoId: { $in: echoes.map((e) => e._id) } })
      .sort({ _id: 1 })
      .lean(),
  ]);
  const byId = new Map(people.map((p) => [p._id.toString(), p]));
  const person = (id: Types.ObjectId): PersonView =>
    personFrom(id.toString(), byId.get(id.toString()));

  return echoes.map((e: EchoDoc & { _id: Types.ObjectId }) => ({
    id: e._id.toString(),
    author: person(e.authorId),
    text: e.text,
    mentions: e.mentionIds.map(person),
    // Newest like first, like Moments.
    likedBy: [...(e.likedByIds ?? [])].reverse().map(person),
    keepsakes: keepsakes
      .filter((k) => k.echoId?.equals(e._id))
      .map(toKeepsakeView),
    createdAt: e.createdAt,
  }));
}

/**
 * Adds "who was there" names (one users lookup) and each Moment's own Keepsakes (one query,
 * read by _id so they stay in upload order). Photo URLs are signed later, after the access check.
 */
export async function hydrate(moments: MomentLean[]): Promise<MomentView[]> {
  if (moments.length === 0) return [];

  const personIds = [
    ...new Map(
      moments.flatMap((m) => m.companionIds).map((id) => [id.toString(), id]),
    ).values(),
  ];
  const [people, keepsakes] = await Promise.all([
    // deleted:ok names only: Shared with and likes by a deleted account stay, shown as Former member (spec 0021 AC-9).
    User.find(
      { _id: { $in: personIds } },
      { displayName: 1, deletedAt: 1 },
    ).lean(),
    Keepsake.find({
      momentId: { $in: moments.map((m) => m._id) },
      echoId: null,
    })
      .sort({ _id: 1 })
      .lean(),
  ]);

  const byUser = new Map(people.map((p) => [p._id.toString(), p]));
  const byMoment = new Map<string, KeepsakeView[]>();
  for (const k of keepsakes) {
    const list = byMoment.get(k.momentId.toString()) ?? [];
    list.push(toKeepsakeView(k));
    byMoment.set(k.momentId.toString(), list);
  }

  return moments.map((m) => {
    const companions = m.companionIds.map((id) =>
      personFrom(id.toString(), byUser.get(id.toString())),
    );
    const byId = new Map(companions.map((c) => [c.id, c]));
    // Newest like is last in the stored list. Ids that are not Companions any more are dropped.
    const likedBy = [...(m.likedByIds ?? [])]
      .reverse()
      .flatMap((id) => byId.get(id.toString()) ?? []);
    return {
      id: m._id.toString(),
      title: m.title,
      story: m.story ?? undefined,
      eventDate: m.eventDate,
      place: m.place ?? undefined,
      authorId: m.authorId.toString(),
      companions,
      likedBy,
      createdAt: m.createdAt,
      ...(m.updatedAt ? { updatedAt: m.updatedAt } : {}),
      keepsakes: byMoment.get(m._id.toString()) ?? [],
    };
  });
}

export type MomentLean = MomentDoc & { _id: Types.ObjectId };

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

/** Spec 0018 AC-16. How many Moments the person shared (they are the author). Served by the `authorId` index. */
export async function countAuthoredMoments(userId: string): Promise<number> {
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  return Moment.countDocuments({ authorId: id });
}

/**
 * Design test (Album opening): how many Moments other people shared with the viewer in the last `days` days (7 on
 * the Album page). Only Moments where the viewer is a Companion count, so it never reveals anything they cannot
 * open. Served by the `{ companionIds, createdAt }` index.
 */
export async function countNewFromCircle(
  viewerId: string,
  days = 7,
): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  await connectDb();
  return Moment.countDocuments({
    companionIds: viewer,
    authorId: { $ne: viewer },
    createdAt: { $gte: since },
  });
}
