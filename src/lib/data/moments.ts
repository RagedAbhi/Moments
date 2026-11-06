import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { deleteObjects } from "@/lib/r2";
import { Echo, type EchoDoc } from "@/models/echo";
import { Keepsake } from "@/models/keepsake";
import { Moment, type MomentDoc } from "@/models/moment";
import { Notification } from "@/models/notification";
import { User } from "@/models/user";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { acceptedFriendsAmong, type PersonView } from "./friends";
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
import { LIMITS, isMomentKeepsakeKey, parseEventDate } from "./rules";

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
  createdAt: Date;
  /** The Moment's own photos in the order they were saved. An Echo's photos come with the Echo. */
  keepsakes: KeepsakeView[];
};

export type EchoView = {
  id: string;
  author: PersonView;
  text: string;
  mentions: PersonView[];
  keepsakes: KeepsakeView[];
  createdAt: Date;
};

export type MomentDetail = MomentView & { echoes: EchoView[] };

export type PinMomentInput = {
  /** From `reserveMomentId`, so the photo keys could already contain it. */
  id: string;
  title: string;
  eventDate: string;
  story?: string;
  place?: string;
  /** Friends to tag. The author is always a Companion and need not be listed. */
  companionIds?: string[];
  keepsakes?: KeepsakeInput[];
};

/** The server creates the id before photos upload so R2 keys can contain it. Nothing is stored yet. */
export function reserveMomentId(): string {
  return new Types.ObjectId().toString();
}

/**
 * AC-2, AC-3, AC-4, AC-17. Pins a Moment for the viewer. The author is always a Companion, and
 * every other Companion must be an accepted friend of the author right now.
 */
export async function pinMoment(viewerId: string, input: PinMomentInput): Promise<MomentView> {
  const authorId = parseObjectId(viewerId);
  if (!authorId) throw new DataError("NOT_FOUND");

  const momentId = parseObjectId(input.id);
  if (!momentId) throw new DataError("INVALID_MOMENT", "Moment id is not valid.");

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length < 1 || title.length > LIMITS.titleMax) throw new DataError("INVALID_MOMENT", "Title is required.");

  const story = optionalText(input.story, LIMITS.storyMax, "story", "INVALID_MOMENT");
  const place = optionalText(input.place, LIMITS.placeMax, "place", "INVALID_MOMENT");

  const date = typeof input.eventDate === "string" ? parseEventDate(input.eventDate) : null;
  if (!date) throw new DataError("INVALID_MOMENT", "Event date is not a real date.");

  const keepsakes = validateKeepsakes(input.keepsakes ?? [], LIMITS.momentKeepsakesMax, (key) =>
    isMomentKeepsakeKey(key, momentId.toString()),
  );

  await connectDb();
  const companionIds = await resolveCompanions(authorId, input.companionIds);

  // Files first: refuse before writing anything if an upload is missing or the wrong size.
  await assertObjectsMatch(keepsakes);

  const now = new Date();

  // No transactions: if either write fails, undo exactly the rows this call wrote (by _id, never by momentId).
  // insertKeepsakes undoes its own rows when it fails.
  const keepsakeIds = await insertKeepsakes({ momentId, echoId: null, uploaderId: authorId, keepsakes, createdAt: now });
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
      .map((recipientId) => ({ recipientId, type: "tagged_companion" as const, actorId: authorId, momentId })),
    now,
  );

  const [view] = await hydrate([(await Moment.findById(momentId).lean())!]);
  return view;
}

/**
 * AC-2, AC-7. A person can read a Moment if they are a Companion, or are mentioned in one of its
 * Echoes. Anyone else gets NOT_FOUND, the same as for a Moment that does not exist.
 */
export async function getMoment(viewerId: string, momentId: string): Promise<MomentDetail> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await findReadableMoment(viewer, id);
  if (!moment) throw new DataError("NOT_FOUND");

  const [view] = await hydrate([moment]);
  return { ...view, echoes: await loadEchoes(moment._id) };
}

/**
 * The single access rule: a Companion, or someone mentioned in an Echo on this Moment.
 * Mention access is never stored on the Moment, so deleting an Echo removes it with no extra step.
 */
export async function findReadableMoment(viewer: Types.ObjectId, id: Types.ObjectId): Promise<MomentLean | null> {
  const asCompanion = await Moment.findOne({ _id: id, companionIds: viewer }).lean();
  if (asCompanion) return asCompanion;
  if (!(await Echo.exists({ momentId: id, mentionIds: viewer }))) return null;
  return Moment.findById(id).lean();
}

export type HearthPage = { moments: MomentView[]; nextCursor: string | null };

/** AC-8: Moments the viewer is a Companion in, newest pinned first, 20 per page, stable cursor. */
export async function listHearth(viewerId: string, cursor?: string | null): Promise<HearthPage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  const filter = after
    ? {
        companionIds: viewer,
        $or: [{ createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $lt: after.id } }],
      }
    : { companionIds: viewer };

  // One extra row tells us whether another page exists without a count query.
  const rows = await Moment.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(LIMITS.hearthPageSize + 1)
    .lean();

  const page = rows.slice(0, LIMITS.hearthPageSize);
  const last = page[page.length - 1];
  const hasMore = rows.length > LIMITS.hearthPageSize;

  return {
    moments: await hydrate(page),
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last._id) : null,
  };
}

export type LifelineYear = { year: string; moments: MomentView[] };

/**
 * AC-9: Moments where both the viewer and the person are Companions, oldest to newest by
 * event date, grouped by year. For yourself it is all your Moments. A Moment dated only `1998`
 * sorts as the start of 1998 and sits under 1998. The year heading is the first four
 * characters of `eventDate`. The viewer is always in the filter, so this can never show a
 * Moment the viewer cannot read.
 */
export async function listLifeline(viewerId: string, personId: string): Promise<LifelineYear[]> {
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
 * AC-10: author only. Anyone else, or a missing Moment, gets NOT_FOUND.
 * Order: collect the file keys, remove the Moment (so it disappears for everyone first),
 * remove its Echoes and Keepsake rows (Echo photos included), then delete the files and ignore
 * failures (an orphan file is accepted). Notifications about the Moment or its Echoes go too.
 */
export async function deleteMoment(viewerId: string, momentId: string): Promise<void> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await Moment.findOne({ _id: id, authorId: viewer }, { _id: 1 }).lean();
  if (!moment) throw new DataError("NOT_FOUND");

  const keepsakes = await Keepsake.find({ momentId: id }, { key: 1, thumbKey: 1 }).lean();
  const keys = keepsakes.flatMap((k) => [k.key, k.thumbKey]);

  await Moment.deleteOne({ _id: id, authorId: viewer });
  await Echo.deleteMany({ momentId: id });
  await Keepsake.deleteMany({ momentId: id });
  await Notification.deleteMany({ momentId: id }); // includes the ones about its Echoes
  await deleteObjects(keys);
}

// ---------------------------------------------------------------------------------------------

/**
 * AC-4: the author is always a Companion. Anyone else must be an accepted friend of the author
 * when the Moment is pinned. Duplicates collapse. Total is capped at 30.
 */
async function resolveCompanions(author: Types.ObjectId, requested: unknown): Promise<Types.ObjectId[]> {
  if (requested === undefined || requested === null) return [author];
  if (!Array.isArray(requested)) throw new DataError("INVALID_MOMENT", "Companions must be a list.");

  const others = new Map<string, Types.ObjectId>();
  for (const raw of requested) {
    const id = parseObjectId(raw);
    if (!id) throw new DataError("NOT_A_FRIEND");
    if (!id.equals(author)) others.set(id.toString(), id);
  }
  if (others.size + 1 > LIMITS.companionsMax) {
    throw new DataError("INVALID_MOMENT", `A Moment has at most ${LIMITS.companionsMax} Companions.`);
  }

  const friends = await acceptedFriendsAmong(author, [...others.values()]);
  if ([...others.keys()].some((id) => !friends.has(id))) throw new DataError("NOT_A_FRIEND");
  return [author, ...others.values()];
}

/** A Moment's Echoes in order (or just one of them), each with its author, mentioned people and photos. */
export async function loadEchoes(momentId: Types.ObjectId, onlyEchoId?: Types.ObjectId): Promise<EchoView[]> {
  const echoes = await Echo.find(onlyEchoId ? { momentId, _id: onlyEchoId } : { momentId }).sort({ createdAt: 1, _id: 1 }).lean();
  if (echoes.length === 0) return [];

  const personIds = [...new Set(echoes.flatMap((e) => [e.authorId, ...e.mentionIds]).map(String))].map((id) => new Types.ObjectId(id));
  const [people, keepsakes] = await Promise.all([
    User.find({ _id: { $in: personIds } }, { displayName: 1 }).lean(),
    Keepsake.find({ momentId, echoId: { $in: echoes.map((e) => e._id) } }).sort({ _id: 1 }).lean(),
  ]);
  const names = new Map(people.map((p) => [p._id.toString(), p.displayName]));
  const person = (id: Types.ObjectId): PersonView => ({ id: id.toString(), displayName: names.get(id.toString()) ?? "Someone" });

  return echoes.map((e: EchoDoc & { _id: Types.ObjectId }) => ({
    id: e._id.toString(),
    author: person(e.authorId),
    text: e.text,
    mentions: e.mentionIds.map(person),
    keepsakes: keepsakes.filter((k) => k.echoId?.equals(e._id)).map(toKeepsakeView),
    createdAt: e.createdAt,
  }));
}

/**
 * Adds "who was there" names (one users lookup) and each Moment's own Keepsakes (one query,
 * read by _id so they stay in upload order). Photo URLs are signed later, after the access check.
 */
export async function hydrate(moments: MomentLean[]): Promise<MomentView[]> {
  if (moments.length === 0) return [];

  const personIds = [...new Map(moments.flatMap((m) => m.companionIds).map((id) => [id.toString(), id])).values()];
  const [people, keepsakes] = await Promise.all([
    User.find({ _id: { $in: personIds } }, { displayName: 1 }).lean(),
    Keepsake.find({ momentId: { $in: moments.map((m) => m._id) }, echoId: null }).sort({ _id: 1 }).lean(),
  ]);

  const names = new Map(people.map((p) => [p._id.toString(), p.displayName]));
  const byMoment = new Map<string, KeepsakeView[]>();
  for (const k of keepsakes) {
    const list = byMoment.get(k.momentId.toString()) ?? [];
    list.push(toKeepsakeView(k));
    byMoment.set(k.momentId.toString(), list);
  }

  return moments.map((m) => ({
    id: m._id.toString(),
    title: m.title,
    story: m.story ?? undefined,
    eventDate: m.eventDate,
    place: m.place ?? undefined,
    authorId: m.authorId.toString(),
    companions: m.companionIds.map((id) => ({ id: id.toString(), displayName: names.get(id.toString()) ?? "Someone" })),
    createdAt: m.createdAt,
    keepsakes: byMoment.get(m._id.toString()) ?? [],
  }));
}

export type MomentLean = MomentDoc & { _id: Types.ObjectId };

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;
}
