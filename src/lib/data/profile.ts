import "server-only";
import { connectDb } from "@/lib/db";
import { Moment } from "@/models/moment";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { friendStatusWith } from "./friends";
import { parseObjectId } from "./ids";
import { hydrate, type MomentView } from "./moments";
import { LIMITS } from "./rules";

// Spec 0016. The Moments on a profile. Every scope has the viewer as a Companion in its filter, so a Moment the
// viewer cannot read can never appear, whatever the scope.

export type ProfileScope = "mine" | "tagged" | "friend_shared" | "together";
export const FRIEND_SCOPES: readonly ProfileScope[] = ["friend_shared", "together"];

export type ProfilePage = { moments: MomentView[]; nextCursor: string | null };

/**
 * `mine`: you authored it. `tagged`: you are a Companion and someone else authored it. `friend_shared`: the friend
 * authored it and you are a Companion. `together`: you and the friend are both Companions and the friend did not
 * author it. The friend scopes need an accepted friendship, else NOT_FOUND. Newest shared first, 20 a page.
 */
export async function listProfileMoments(
  viewerId: string,
  scope: ProfileScope,
  personId?: string | null,
  cursor?: string | null,
): Promise<ProfilePage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const isFriendScope = FRIEND_SCOPES.includes(scope);
  const friend = isFriendScope ? parseObjectId(personId ?? "") : null;
  if (isFriendScope && !friend) throw new DataError("NOT_FOUND");
  if (!isFriendScope && personId) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  if (friend && (await friendStatusWith(viewerId, friend.toString()).catch(() => "none")) !== "accepted") {
    throw new DataError("NOT_FOUND");
  }

  const filters: Record<ProfileScope, object> = {
    mine: { authorId: viewer, companionIds: viewer },
    tagged: { companionIds: viewer, authorId: { $ne: viewer } },
    friend_shared: { authorId: friend, companionIds: viewer },
    together: { companionIds: { $all: [viewer, friend] }, authorId: { $ne: friend } },
  };
  const filter = after
    ? { ...filters[scope], $or: [{ createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $lt: after.id } }] }
    : filters[scope];

  const pageSize = LIMITS.hearthPageSize;
  const rows = await Moment.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(pageSize + 1)
    .lean();
  const page = rows.slice(0, pageSize);
  const last = page[page.length - 1];
  return {
    moments: await hydrate(page),
    nextCursor: rows.length > pageSize && last ? encodeCursor(last.createdAt, last._id) : null,
  };
}
