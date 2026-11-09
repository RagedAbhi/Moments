import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Friendship } from "@/models/friendship";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { markFriendRequestsRead, notify } from "./notify";
import { countTagsBy, onFriendshipChanged } from "./tags";
import { friendshipPair, isValidUsername, normalizeUsername } from "./rules";

// The Circle is simply a person's accepted friendships. Friendship rows are the only place a
// link between two people is stored, and the pair key makes a second row for a pair impossible.
// A request tells the other person; an accept tells the original requester (AC-12).

export type PersonView = { id: string; displayName: string };
/** A friend in the Circle. `canHelp` is a yes or no only; the email state itself is never returned (spec 0003 AC-10). */
export type FriendView = PersonView & { username: string; canHelp: boolean };
export type FriendStatusWith = "none" | "sent" | "received" | "accepted";
export type FriendStatus = "pending" | "accepted";

/** Exact username only. There is no browsable list of everyone in the app. */
export async function findUserByUsername(viewerId: string, username: string): Promise<PersonView> {
  if (!parseObjectId(viewerId)) throw new DataError("NOT_FOUND");
  const name = normalizeUsername(typeof username === "string" ? username : "");
  if (!isValidUsername(name)) throw new DataError("NOT_FOUND");

  await connectDb();
  const user = await User.findOne({ username: name }, { displayName: 1 }).lean();
  if (!user) throw new DataError("NOT_FOUND");
  return { id: user._id.toString(), displayName: user.displayName };
}

/**
 * AC-5. Sends a request, or accepts one when the other person already asked you. Two requests at
 * the same time end as one accepted friendship: the unique pair key decides the race, and the
 * loser of the insert reads the winner's row and treats its own request as an accept.
 */
export async function requestFriend(viewerId: string, otherId: string): Promise<FriendStatus> {
  const viewer = parseObjectId(viewerId);
  const other = parseObjectId(otherId);
  if (!viewer || !other || viewer.equals(other)) throw new DataError("NOT_FOUND");

  await connectDb();
  if (!(await User.exists({ _id: other }))) throw new DataError("NOT_FOUND");

  const { userIds, pairKey } = friendshipPair(viewer.toString(), other.toString());
  let created: { _id: Types.ObjectId } | null = null;
  try {
    created = await Friendship.create({ userIds, pairKey, requesterId: viewer, status: "pending" });
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
  if (created) {
    await notify([{ recipientId: other, type: "friend_request", actorId: viewer, friendshipId: created._id }]);
    return "pending";
  }

  const row = await Friendship.findOne({ pairKey }).lean();
  if (!row) return requestFriend(viewerId, otherId); // the row vanished (declined) between the two calls
  if (row.status === "accepted") throw new DataError("ALREADY_FRIENDS");
  if (row.requesterId.equals(viewer)) return "pending"; // asking twice changes nothing

  // The other person asked first: this is an accept. Conditional, so it happens once, and only
  // the call that really accepted it tells the original requester (AC-12).
  const accepted = await Friendship.findOneAndUpdate(
    { _id: row._id, status: "pending" },
    { $set: { status: "accepted", respondedAt: new Date() } },
    { projection: { _id: 1 } },
  ).lean();
  if (accepted) {
    await markFriendRequestsRead(viewer, row.requesterId);
    await notify([{ recipientId: row.requesterId, type: "friend_accepted", actorId: viewer, friendshipId: row._id }]);
    await onFriendshipChanged(viewer.toString(), other.toString(), "accepted");
  }
  return "accepted";
}

/** AC-5. Only the person who was asked can accept or decline. Declining deletes the row. */
export async function respondFriend(viewerId: string, requesterId: string, accept: boolean): Promise<FriendStatus | "declined"> {
  const viewer = parseObjectId(viewerId);
  const requester = parseObjectId(requesterId);
  if (!viewer || !requester) throw new DataError("NO_SUCH_REQUEST");

  await connectDb();
  const { pairKey } = friendshipPair(viewer.toString(), requester.toString());
  const filter = { pairKey, status: "pending" as const, requesterId: requester };

  if (accept) {
    const row = await Friendship.findOneAndUpdate(
      filter,
      { $set: { status: "accepted", respondedAt: new Date() } },
      { projection: { _id: 1 } },
    ).lean();
    if (!row) throw new DataError("NO_SUCH_REQUEST");
    await markFriendRequestsRead(viewer, requester);
    await notify([{ recipientId: requester, type: "friend_accepted", actorId: viewer, friendshipId: row._id }]);
    await onFriendshipChanged(viewer.toString(), requester.toString(), "accepted");
    return "accepted";
  }
  const result = await Friendship.deleteOne(filter);
  if (result.deletedCount === 0) throw new DataError("NO_SUCH_REQUEST");
  await markFriendRequestsRead(viewer, requester);
  await onFriendshipChanged(viewer.toString(), requester.toString(), "ended");
  return "declined";
}

/**
 * AC-5. Removes the row between you and the other person: unfriend when accepted, cancel when
 * you sent a pending request. Existing Moments and Echoes are not touched.
 */
export async function unfriend(viewerId: string, otherId: string): Promise<void> {
  const viewer = parseObjectId(viewerId);
  const other = parseObjectId(otherId);
  if (!viewer || !other) throw new DataError("NOT_FOUND");

  await connectDb();
  const { pairKey } = friendshipPair(viewer.toString(), other.toString());
  // A pending request you received is declined with respondFriend, not removed here.
  const result = await Friendship.deleteOne({
    pairKey,
    $or: [{ status: "accepted" }, { status: "pending", requesterId: viewer }],
  });
  if (result.deletedCount === 0) throw new DataError("NOT_FOUND");
  // Cancel (you sent it) or unfriend: any request notification between the two stops counting.
  await markFriendRequestsRead(other, viewer);
  await markFriendRequestsRead(viewer, other);
  await onFriendshipChanged(viewer.toString(), other.toString(), "ended");
}

/** The viewer's Circle, by name. */
export async function listFriends(viewerId: string): Promise<FriendView[]> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");

  await connectDb();
  const rows = await Friendship.find({ userIds: viewer, status: "accepted" }, { userIds: 1 }).lean();
  const friendIds = rows.flatMap((r) => r.userIds.filter((id) => !id.equals(viewer)));
  const users = await User.find({ _id: { $in: friendIds } }, { displayName: 1, username: 1, emailVerifiedAt: 1 }).lean();
  return users
    .map((u) => ({ id: u._id.toString(), displayName: u.displayName, username: u.username, canHelp: !u.emailVerifiedAt }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** `taggedCount`: Moments the sender tagged you in while waiting for you to accept (spec 0006 AC-12). Never a title or content. */
export type IncomingRequest = PersonView & { taggedCount: number };
export type FriendRequests = { incoming: IncomingRequest[]; outgoing: PersonView[] };

/** Pending requests in both directions, for the friends screen. */
export async function listRequests(viewerId: string): Promise<FriendRequests> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");

  await connectDb();
  const rows = await Friendship.find({ userIds: viewer, status: "pending" }).sort({ createdAt: -1 }).lean();
  const otherOf = (r: (typeof rows)[number]) => r.userIds.find((id) => !id.equals(viewer))!;
  const users = await User.find({ _id: { $in: rows.map(otherOf) } }, { displayName: 1 }).lean();
  const names = new Map(users.map((u) => [u._id.toString(), u.displayName]));
  const view = (r: (typeof rows)[number]): PersonView => ({
    id: otherOf(r).toString(),
    displayName: names.get(otherOf(r).toString()) ?? "Someone",
  });

  const tagged = await countTagsBy(viewerId);
  return {
    incoming: rows
      .filter((r) => !r.requesterId.equals(viewer))
      .map((r) => ({ ...view(r), taggedCount: tagged.get(otherOf(r).toString()) ?? 0 })),
    outgoing: rows.filter((r) => r.requesterId.equals(viewer)).map(view),
  };
}

/** AC-4 (spec 0005). Pending requests other people sent to the viewer. */
export async function countIncomingRequests(viewerId: string): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) return 0;

  await connectDb();
  return Friendship.countDocuments({ userIds: viewer, status: "pending", requesterId: { $ne: viewer } });
}

/** Where the viewer and another person stand: drives the lookup result and the invite landing panel. */
export async function friendStatusWith(viewerId: string, otherId: string): Promise<FriendStatusWith> {
  const viewer = parseObjectId(viewerId);
  const other = parseObjectId(otherId);
  if (!viewer || !other || viewer.equals(other)) throw new DataError("NOT_FOUND");

  await connectDb();
  const { pairKey } = friendshipPair(viewer.toString(), other.toString());
  const row = await Friendship.findOne({ pairKey }, { status: 1, requesterId: 1 }).lean();
  if (!row) return "none";
  if (row.status === "accepted") return "accepted";
  return row.requesterId.equals(viewer) ? "sent" : "received";
}

/** Which of these people are accepted friends of `personId`? Used to check tags and mentions. */
export async function acceptedFriendsAmong(personId: Types.ObjectId, candidates: Types.ObjectId[]): Promise<Set<string>> {
  if (candidates.length === 0) return new Set();
  const pairKeys = candidates.map((c) => friendshipPair(personId.toString(), c.toString()).pairKey);
  const rows = await Friendship.find({ pairKey: { $in: pairKeys }, status: "accepted" }, { userIds: 1 }).lean();
  return new Set(rows.flatMap((r) => r.userIds.map(String)).filter((id) => id !== personId.toString()));
}
