import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { deleteObjects } from "@/lib/storage";
import { Echo } from "@/models/echo";
import { Keepsake } from "@/models/keepsake";
import { Moment } from "@/models/moment";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { acceptedFriendsAmong, listFriends } from "./friends";
import { parseObjectId } from "./ids";
import {
  assertObjectsMatch,
  insertKeepsakes,
  validateKeepsakes,
  type KeepsakeInput,
} from "./keepsakes";
import {
  findReadableMoment,
  hydrate,
  loadEchoes,
  type EchoView,
  type MomentView,
  type MomentLean,
} from "./moments";
import { notify } from "./notify";
import { archiveEcho, hasActiveArchive } from "./retention";
import { LIMITS, THROTTLE, isEchoKeepsakeKey } from "./rules";
import { consumeRate, echoKey } from "./throttle";

export type AddEchoInput = {
  /** From `reserveEchoId`, so the photo keys could already contain it. */
  id: string;
  momentId: string;
  text: string;
  mentionIds?: string[];
  keepsakes?: KeepsakeInput[];
};

/**
 * Finds the Moment and checks the viewer may write on it. Someone who cannot read it at all gets
 * NOT_FOUND. Someone who can read it only through a mention gets NOT_COMPANION (AC-6).
 */
async function requireCompanionOf(
  viewer: Types.ObjectId,
  momentId: Types.ObjectId,
): Promise<MomentLean> {
  const moment = await findReadableMoment(viewer, momentId);
  if (!moment) throw new DataError("NOT_FOUND");
  if (!moment.companionIds.some((id) => id.equals(viewer)))
    throw new DataError("NOT_COMPANION");
  return moment;
}

/** The Moment's author, or an accepted friend of the author. Used for Echoes (spec 0009) and likes (spec 0010). */
export async function isAuthorOrFriendOfAuthor(
  viewer: Types.ObjectId,
  moment: { authorId: Types.ObjectId },
): Promise<boolean> {
  if (moment.authorId.equals(viewer)) return true;
  const friends = await acceptedFriendsAmong(moment.authorId, [viewer]);
  return friends.has(viewer.toString());
}

/**
 * Spec 0009 AC-3. Beyond being a Companion, the writer must be the Moment's author or an accepted friend
 * of the author, and the Moment must hold fewer than 100 Echoes. A former friend who was a Companion keeps
 * reading but gets CANNOT_ADD_ECHO. The count is read before the insert, so a race can pass the cap by a few.
 */
async function requireMayAdd(
  viewer: Types.ObjectId,
  momentId: Types.ObjectId,
): Promise<MomentLean> {
  const moment = await requireCompanionOf(viewer, momentId);
  if (!(await isAuthorOrFriendOfAuthor(viewer, moment)))
    throw new DataError("CANNOT_ADD_ECHO");
  if ((await Echo.countDocuments({ momentId })) >= LIMITS.echoesPerMomentMax)
    throw new DataError("ECHO_LIMIT");
  return moment;
}

/** The server creates the id before the Echo is written. Only someone who may add an Echo gets one. */
export async function reserveEchoId(
  viewerId: string,
  momentId: string,
): Promise<string> {
  const viewer = parseObjectId(viewerId);
  const moment = parseObjectId(momentId);
  if (!viewer || !moment) throw new DataError("NOT_FOUND");

  await connectDb();
  await requireMayAdd(viewer, moment);
  return new Types.ObjectId().toString();
}

export type EchoAccess =
  "can_add" | "not_friend_of_author" | "full" | "reader_only";

/**
 * Spec 0009 AC-3. What this viewer may do about Echoes on a Moment they can read, so the page can show the
 * box or the line that takes its place. Someone who cannot read the Moment gets NOT_FOUND.
 */
export async function echoAccess(
  viewerId: string,
  momentId: string,
): Promise<EchoAccess> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await findReadableMoment(viewer, id);
  if (!moment) throw new DataError("NOT_FOUND");
  if (!moment.companionIds.some((c) => c.equals(viewer))) return "reader_only";
  if (!(await isAuthorOrFriendOfAuthor(viewer, moment)))
    return "not_friend_of_author";
  return (await Echo.countDocuments({ momentId: id })) >=
    LIMITS.echoesPerMomentMax
    ? "full"
    : "can_add";
}

/**
 * Spec 0009 AC-4. The Echo this person already saved under this id on this Moment, or null. A repeat share
 * (double tap, lost reply) finds it and succeeds. Id, author and Moment must all match.
 */
export async function findOwnEcho(
  viewerId: string,
  momentId: string,
  echoId: string,
): Promise<EchoView | null> {
  const viewer = parseObjectId(viewerId);
  const moment = parseObjectId(momentId);
  const id = parseObjectId(echoId);
  if (!viewer || !moment || !id) return null;

  await connectDb();
  if (!(await Echo.exists({ _id: id, momentId: moment, authorId: viewer })))
    return null;
  const [view] = await loadEchoes(moment, id);
  return view ?? null;
}

/**
 * AC-6, AC-17 (spec 0002) and AC-3, AC-12, AC-13 (spec 0009). Only a Companion who is the Moment's author or
 * an accepted friend of the author can add an Echo, while the Moment holds fewer than 100 and the person has
 * added fewer than 20 in 15 minutes. It needs text, and may carry up to 5 photos and up to 10 mentions. Every
 * mention must be an accepted friend of both the Echo author and the Moment author, may not be the author, and
 * counts once however often it is listed. A repeated Echo id throws ECHO_EXISTS.
 */
export async function addEcho(
  viewerId: string,
  input: AddEchoInput,
): Promise<EchoView> {
  const author = parseObjectId(viewerId);
  const momentId = parseObjectId(input.momentId);
  if (!author || !momentId) throw new DataError("NOT_FOUND");

  const echoId = parseObjectId(input.id);
  if (!echoId) throw new DataError("INVALID_ECHO", "Echo id is not valid.");

  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (text.length < 1 || text.length > LIMITS.echoTextMax)
    throw new DataError("INVALID_ECHO", "An Echo needs some words.");

  await connectDb();
  const moment = await requireMayAdd(author, momentId);
  const mentionIds = await resolveMentions(
    author,
    moment.authorId,
    input.mentionIds,
  );

  const keepsakes = validateKeepsakes(
    input.keepsakes ?? [],
    LIMITS.echoKeepsakesMax,
    (key) => isEchoKeepsakeKey(key, momentId.toString(), echoId.toString()),
  );
  await assertObjectsMatch(keepsakes);

  // Spent last, so a refused or repeated share never uses up the allowance (spec 0009 AC-4, AC-13).
  await consumeRate(echoKey(viewerId), THROTTLE.echoesMax);

  const now = new Date();
  const keepsakeIds = await insertKeepsakes({
    momentId,
    echoId,
    uploaderId: author,
    keepsakes,
    createdAt: now,
  });
  try {
    await Echo.create({
      _id: echoId,
      momentId,
      authorId: author,
      text,
      mentionIds,
      createdAt: now,
    });
  } catch (error) {
    await Keepsake.deleteMany({ _id: { $in: keepsakeIds } });
    if ((error as { code?: number })?.code === 11000)
      throw new DataError("ECHO_EXISTS", "That Echo id is already used.");
    throw error;
  }

  // The Moment may have been deleted while this Echo was being written. Re-read it, and if it is
  // gone remove what we just wrote so no Echo points at nothing.
  if (!(await Moment.exists({ _id: momentId }))) {
    await Echo.deleteOne({ _id: echoId });
    await Keepsake.deleteMany({ _id: { $in: keepsakeIds } });
    await deleteObjects(keepsakes.flatMap((k) => [k.key, k.thumbKey]));
    throw new DataError("NOT_FOUND");
  }

  // AC-12: everyone on the Moment plus everyone mentioned, minus the author, one notification
  // each. A person who is both a Companion and mentioned gets only the mention.
  const mentioned = new Set(mentionIds.map(String));
  const recipients = new Map(
    [...moment.companionIds, ...mentionIds].map(
      (id) => [id.toString(), id] as const,
    ),
  );
  await notify(
    [...recipients.values()].map((recipientId) => ({
      recipientId,
      type: mentioned.has(recipientId.toString())
        ? ("mentioned_echo" as const)
        : ("new_echo" as const),
      actorId: author,
      momentId,
      echoId,
    })),
    now,
  );

  const [view] = await loadEchoes(momentId, echoId);
  return view;
}

/** AC-6: mentions are friends of both authors, never the author, no duplicates, at most 10. */
async function resolveMentions(
  echoAuthor: Types.ObjectId,
  momentAuthor: Types.ObjectId,
  requested: unknown,
): Promise<Types.ObjectId[]> {
  if (requested === undefined || requested === null) return [];
  if (!Array.isArray(requested)) throw new DataError("INVALID_MENTION");

  const unique = new Map<string, Types.ObjectId>();
  for (const raw of requested) {
    const id = parseObjectId(raw);
    if (!id || id.equals(echoAuthor))
      throw new DataError("INVALID_MENTION", "You cannot mention yourself.");
    unique.set(id.toString(), id);
  }
  if (unique.size > LIMITS.mentionsMax)
    throw new DataError(
      "INVALID_MENTION",
      `At most ${LIMITS.mentionsMax} mentions.`,
    );

  const ids = [...unique.values()];
  const ofEchoAuthor = await acceptedFriendsAmong(echoAuthor, ids);
  const ofMomentAuthor = momentAuthor.equals(echoAuthor)
    ? ofEchoAuthor
    : await acceptedFriendsAmong(momentAuthor, ids);
  if (
    ids.some(
      (id) =>
        !ofEchoAuthor.has(id.toString()) || !ofMomentAuthor.has(id.toString()),
    )
  ) {
    throw new DataError("NOT_A_FRIEND");
  }
  return ids;
}

/**
 * Spec 0009 AC-7. Sorts the people someone wants to mention with the same rules as `addEcho`, so the action can
 * name the ones who fail. Malformed ids, yourself and people who are not friends of both authors are invalid.
 * Each id appears once. `addEcho` still enforces the rules itself.
 */
export async function classifyMentions(
  viewerId: string,
  momentId: string,
  ids: readonly unknown[],
): Promise<{ valid: string[]; invalid: string[] }> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await findReadableMoment(viewer, id);
  if (!moment) throw new DataError("NOT_FOUND");

  const invalid: string[] = [];
  const seen = new Set<string>();
  const candidates: Types.ObjectId[] = [];
  for (const raw of ids) {
    const person = parseObjectId(raw);
    if (!person || person.equals(viewer)) {
      invalid.push(String(raw));
      continue;
    }
    if (seen.has(person.toString())) continue;
    seen.add(person.toString());
    candidates.push(person);
  }

  const ofViewer = await acceptedFriendsAmong(viewer, candidates);
  const ofAuthor = moment.authorId.equals(viewer)
    ? ofViewer
    : await acceptedFriendsAmong(moment.authorId, candidates);
  const valid: string[] = [];
  for (const person of candidates) {
    const key = person.toString();
    if (ofViewer.has(key) && ofAuthor.has(key)) valid.push(key);
    else invalid.push(key);
  }
  return { valid, invalid };
}

export type Mentionable = { id: string; displayName: string; username: string };

/**
 * Spec 0009 AC-5. The people this viewer may mention on a Moment: friends of both the viewer and the Moment's
 * author who are not already Companions, by name. Only a Companion gets a list; a reader gets none.
 */
export async function listMentionable(
  viewerId: string,
  momentId: string,
): Promise<Mentionable[]> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await findReadableMoment(viewer, id);
  if (!moment) throw new DataError("NOT_FOUND");
  if (!moment.companionIds.some((c) => c.equals(viewer))) return [];

  const mine = await listFriends(viewerId);
  const ofAuthor = moment.authorId.equals(viewer)
    ? new Set(mine.map((f) => f.id))
    : await acceptedFriendsAmong(
        moment.authorId,
        mine.flatMap((f) => parseObjectId(f.id) ?? []),
      );
  const companions = new Set(moment.companionIds.map(String));
  return mine
    .filter((f) => ofAuthor.has(f.id) && !companions.has(f.id))
    .map(({ id: friendId, displayName, username }) => ({
      id: friendId,
      displayName,
      username,
    }));
}

/**
 * Spec 0021 AC-2, AC-3 (amends spec 0002 AC-10): the Echo's author, or the author of the Moment it is on (anyone
 * else gets NOT_FOUND). The Echo and its Keepsake rows are copied into the archive first, then removed. Photo files
 * stay in storage. People it mentioned lose access automatically, because access is read from Echoes, unless
 * another Echo mentions them. Notifications about the Echo go too. Running it again finishes a failed delete.
 */
export async function deleteEcho(
  viewerId: string,
  echoId: string,
): Promise<void> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(echoId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const echo = await Echo.findById(id, { authorId: 1, momentId: 1 }).lean();
  if (!echo) {
    if (!(await hasActiveArchive("echo", id, viewer)))
      throw new DataError("NOT_FOUND");
    await archiveEcho(id, { kind: "user", id: viewer }, "author_delete");
    return;
  }
  const isAuthor = echo.authorId.equals(viewer);
  if (!isAuthor) {
    const moment = await Moment.findById(echo.momentId, { authorId: 1 }).lean();
    if (!moment || !moment.authorId.equals(viewer))
      throw new DataError("NOT_FOUND");
  }

  await archiveEcho(
    id,
    { kind: "user", id: viewer },
    isAuthor ? "author_delete" : "moment_author_removed_echo",
  );
}

export type MentionedInPage = {
  moments: MomentView[];
  nextCursor: string | null;
};

/**
 * AC-7: the Moments the viewer was mentioned in, newest mention first, so nobody depends on a
 * notification to find one. Paged by Echo. A Moment with several mentions of the viewer can show
 * again on a later page.
 */
export async function listMentionedIn(
  viewerId: string,
  cursor?: string | null,
  pageSize: number = LIMITS.hearthPageSize,
): Promise<MentionedInPage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  const filter = after
    ? {
        mentionIds: viewer,
        $or: [
          { createdAt: { $lt: after.createdAt } },
          { createdAt: after.createdAt, _id: { $lt: after.id } },
        ],
      }
    : { mentionIds: viewer };

  const rows = await Echo.find(filter, { momentId: 1, createdAt: 1 })
    .sort({ createdAt: -1, _id: -1 })
    .limit(pageSize + 1)
    .lean();

  const page = rows.slice(0, pageSize);
  const last = page[page.length - 1];
  const momentIds = [
    ...new Map(page.map((r) => [r.momentId.toString(), r.momentId])).values(),
  ];

  const moments = await Moment.find({ _id: { $in: momentIds } }).lean();
  const byId = new Map(moments.map((m) => [m._id.toString(), m]));
  const ordered: MomentLean[] = momentIds.flatMap(
    (id) => byId.get(id.toString()) ?? [],
  );

  return {
    moments: await hydrate(ordered),
    nextCursor:
      rows.length > pageSize && last
        ? encodeCursor(last.createdAt, last._id)
        : null,
  };
}
