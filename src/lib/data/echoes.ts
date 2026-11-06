import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { deleteObjects } from "@/lib/r2";
import { Echo } from "@/models/echo";
import { Keepsake } from "@/models/keepsake";
import { Moment } from "@/models/moment";
import { Notification } from "@/models/notification";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { acceptedFriendsAmong } from "./friends";
import { parseObjectId } from "./ids";
import { assertObjectsMatch, insertKeepsakes, validateKeepsakes, type KeepsakeInput } from "./keepsakes";
import { findReadableMoment, hydrate, loadEchoes, type EchoView, type MomentView, type MomentLean } from "./moments";
import { notify } from "./notify";
import { LIMITS, isEchoKeepsakeKey } from "./rules";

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
async function requireCompanionOf(viewer: Types.ObjectId, momentId: Types.ObjectId): Promise<MomentLean> {
  const moment = await findReadableMoment(viewer, momentId);
  if (!moment) throw new DataError("NOT_FOUND");
  if (!moment.companionIds.some((id) => id.equals(viewer))) throw new DataError("NOT_COMPANION");
  return moment;
}

/** The server creates the id before photos upload so R2 keys can contain it. Companions only. */
export async function reserveEchoId(viewerId: string, momentId: string): Promise<string> {
  const viewer = parseObjectId(viewerId);
  const moment = parseObjectId(momentId);
  if (!viewer || !moment) throw new DataError("NOT_FOUND");

  await connectDb();
  await requireCompanionOf(viewer, moment);
  return new Types.ObjectId().toString();
}

/**
 * AC-6, AC-17. Only a Companion can add an Echo. It needs text, and may carry up to 5 photos and
 * up to 10 mentions. Every mention must be an accepted friend of both the Echo author and the
 * Moment author, may not be the author, and counts once however often it is listed.
 */
export async function addEcho(viewerId: string, input: AddEchoInput): Promise<EchoView> {
  const author = parseObjectId(viewerId);
  const momentId = parseObjectId(input.momentId);
  if (!author || !momentId) throw new DataError("NOT_FOUND");

  const echoId = parseObjectId(input.id);
  if (!echoId) throw new DataError("INVALID_ECHO", "Echo id is not valid.");

  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (text.length < 1 || text.length > LIMITS.echoTextMax) throw new DataError("INVALID_ECHO", "An Echo needs some words.");

  await connectDb();
  const moment = await requireCompanionOf(author, momentId);
  const mentionIds = await resolveMentions(author, moment.authorId, input.mentionIds);

  const keepsakes = validateKeepsakes(input.keepsakes ?? [], LIMITS.echoKeepsakesMax, (key) =>
    isEchoKeepsakeKey(key, momentId.toString(), echoId.toString()),
  );
  await assertObjectsMatch(keepsakes);

  const now = new Date();
  const keepsakeIds = await insertKeepsakes({ momentId, echoId, uploaderId: author, keepsakes, createdAt: now });
  try {
    await Echo.create({ _id: echoId, momentId, authorId: author, text, mentionIds, createdAt: now });
  } catch (error) {
    await Keepsake.deleteMany({ _id: { $in: keepsakeIds } });
    if ((error as { code?: number })?.code === 11000) throw new DataError("INVALID_ECHO", "That Echo id is already used.");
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
  const recipients = new Map([...moment.companionIds, ...mentionIds].map((id) => [id.toString(), id] as const));
  await notify(
    [...recipients.values()].map((recipientId) => ({
      recipientId,
      type: mentioned.has(recipientId.toString()) ? ("mentioned_echo" as const) : ("new_echo" as const),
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
    if (!id || id.equals(echoAuthor)) throw new DataError("INVALID_MENTION", "You cannot mention yourself.");
    unique.set(id.toString(), id);
  }
  if (unique.size > LIMITS.mentionsMax) throw new DataError("INVALID_MENTION", `At most ${LIMITS.mentionsMax} mentions.`);

  const ids = [...unique.values()];
  const ofEchoAuthor = await acceptedFriendsAmong(echoAuthor, ids);
  const ofMomentAuthor = momentAuthor.equals(echoAuthor) ? ofEchoAuthor : await acceptedFriendsAmong(momentAuthor, ids);
  if (ids.some((id) => !ofEchoAuthor.has(id.toString()) || !ofMomentAuthor.has(id.toString()))) {
    throw new DataError("NOT_A_FRIEND");
  }
  return ids;
}

/**
 * AC-10: author only (anyone else gets NOT_FOUND). Removes the Echo, its Keepsake rows and files.
 * People it mentioned lose access automatically, because access is read from Echoes, unless
 * another Echo mentions them. Notifications about the Echo go too.
 */
export async function deleteEcho(viewerId: string, echoId: string): Promise<void> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(echoId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const echo = await Echo.findOne({ _id: id, authorId: viewer }, { _id: 1 }).lean();
  if (!echo) throw new DataError("NOT_FOUND");

  const keepsakes = await Keepsake.find({ echoId: id }, { key: 1, thumbKey: 1 }).lean();
  await Echo.deleteOne({ _id: id, authorId: viewer });
  await Keepsake.deleteMany({ echoId: id });
  await Notification.deleteMany({ echoId: id });
  await deleteObjects(keepsakes.flatMap((k) => [k.key, k.thumbKey]));
}

export type MentionedInPage = { moments: MomentView[]; nextCursor: string | null };

/**
 * AC-7: the Moments the viewer was mentioned in, newest mention first, so nobody depends on a
 * notification to find one. Paged by Echo. A Moment with several mentions of the viewer can show
 * again on a later page.
 */
export async function listMentionedIn(viewerId: string, cursor?: string | null): Promise<MentionedInPage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  const filter = after
    ? {
        mentionIds: viewer,
        $or: [{ createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $lt: after.id } }],
      }
    : { mentionIds: viewer };

  const rows = await Echo.find(filter, { momentId: 1, createdAt: 1 })
    .sort({ createdAt: -1, _id: -1 })
    .limit(LIMITS.hearthPageSize + 1)
    .lean();

  const page = rows.slice(0, LIMITS.hearthPageSize);
  const last = page[page.length - 1];
  const momentIds = [...new Map(page.map((r) => [r.momentId.toString(), r.momentId])).values()];

  const moments = await Moment.find({ _id: { $in: momentIds } }).lean();
  const byId = new Map(moments.map((m) => [m._id.toString(), m]));
  const ordered: MomentLean[] = momentIds.flatMap((id) => byId.get(id.toString()) ?? []);

  return {
    moments: await hydrate(ordered),
    nextCursor: rows.length > LIMITS.hearthPageSize && last ? encodeCursor(last.createdAt, last._id) : null,
  };
}
