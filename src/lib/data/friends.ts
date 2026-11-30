import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Friendship } from "@/models/friendship";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { markFriendRequestsRead, notify } from "./notify";
import { countTagsBy, onFriendshipChanged } from "./tags";
import {
  SEARCH,
  USERNAME_PATTERN,
  LIMITS,
  friendshipPair,
  isValidUsername,
  normalizeUsername,
} from "./rules";

// The Circle is simply a person's accepted friendships. Friendship rows are the only place a
// link between two people is stored, and the pair key makes a second row for a pair impossible.
// A request tells the other person; an accept tells the original requester (AC-12).

export type PersonView = {
  id: string;
  displayName: string;
  /** Spec 0021 AC-9: a deleted account. Shown as "Former member", with no link and no avatar. */
  former?: boolean;
};
export type FriendView = PersonView & { username: string };

/** Spec 0017 AC-9: a pending account (email not confirmed yet) is never found, asked, or listed. */
const NOT_PENDING = { pendingUntil: { $exists: false } } as const;
/**
 * Spec 0021 AC-8: a deleted account is never found, asked, listed or counted when one person looks up another.
 * Add this to every `User` lookup of other people (a test walks the data layer and fails on one that has neither
 * this nor a reason comment beside it).
 */
export const NOT_DELETED = { deletedAt: { $exists: false } } as const;

export const FORMER_MEMBER = "Former member";

/** The one name helper (spec 0021 AC-9): a deleted account is "Former member", a missing row keeps "Someone". */
export function personFrom(
  id: string,
  user: { displayName: string; deletedAt?: Date | null } | undefined,
): PersonView {
  if (user?.deletedAt) return { id, displayName: FORMER_MEMBER, former: true };
  return { id, displayName: user?.displayName ?? "Someone" };
}
export type FriendStatusWith = "none" | "sent" | "received" | "accepted";
export type FriendStatus = "pending" | "accepted";

/** Exact username only. There is no browsable list of everyone in the app. */
export async function findUserByUsername(
  viewerId: string,
  username: string,
): Promise<PersonView> {
  if (!parseObjectId(viewerId)) throw new DataError("NOT_FOUND");
  const name = normalizeUsername(typeof username === "string" ? username : "");
  if (!isValidUsername(name)) throw new DataError("NOT_FOUND");

  await connectDb();
  const user = await User.findOne(
    { username: name, ...NOT_PENDING, ...NOT_DELETED },
    { displayName: 1 },
  ).lean();
  if (!user) throw new DataError("NOT_FOUND");
  return { id: user._id.toString(), displayName: user.displayName };
}

/**
 * AC-5. Sends a request, or accepts one when the other person already asked you. Two requests at
 * the same time end as one accepted friendship: the unique pair key decides the race, and the
 * loser of the insert reads the winner's row and treats its own request as an accept.
 */
export async function requestFriend(
  viewerId: string,
  otherId: string,
): Promise<FriendStatus> {
  const viewer = parseObjectId(viewerId);
  const other = parseObjectId(otherId);
  if (!viewer || !other || viewer.equals(other))
    throw new DataError("NOT_FOUND");

  await connectDb();
  if (!(await User.exists({ _id: other, ...NOT_PENDING, ...NOT_DELETED })))
    throw new DataError("NOT_FOUND");

  const { userIds, pairKey } = friendshipPair(
    viewer.toString(),
    other.toString(),
  );
  let created: { _id: Types.ObjectId } | null = null;
  try {
    created = await Friendship.create({
      userIds,
      pairKey,
      requesterId: viewer,
      status: "pending",
    });
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
  if (created) {
    await notify([
      {
        recipientId: other,
        type: "friend_request",
        actorId: viewer,
        friendshipId: created._id,
      },
    ]);
    return "pending";
  }

  // deleted:ok the other person was checked just above with NOT_DELETED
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
    await notify([
      {
        recipientId: row.requesterId,
        type: "friend_accepted",
        actorId: viewer,
        friendshipId: row._id,
      },
    ]);
    await onFriendshipChanged(viewer.toString(), other.toString(), "accepted");
  }
  return "accepted";
}

/** AC-5. Only the person who was asked can accept or decline. Declining deletes the row. */
export async function respondFriend(
  viewerId: string,
  requesterId: string,
  accept: boolean,
): Promise<FriendStatus | "declined"> {
  const viewer = parseObjectId(viewerId);
  const requester = parseObjectId(requesterId);
  if (!viewer || !requester) throw new DataError("NO_SUCH_REQUEST");

  await connectDb();
  const { pairKey } = friendshipPair(viewer.toString(), requester.toString());
  const filter = {
    pairKey,
    status: "pending" as const,
    requesterId: requester,
  };

  if (accept) {
    const row = await Friendship.findOneAndUpdate(
      filter,
      { $set: { status: "accepted", respondedAt: new Date() } },
      { projection: { _id: 1 } },
    ).lean();
    if (!row) throw new DataError("NO_SUCH_REQUEST");
    await markFriendRequestsRead(viewer, requester);
    await notify([
      {
        recipientId: requester,
        type: "friend_accepted",
        actorId: viewer,
        friendshipId: row._id,
      },
    ]);
    await onFriendshipChanged(
      viewer.toString(),
      requester.toString(),
      "accepted",
    );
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
export async function unfriend(
  viewerId: string,
  otherId: string,
): Promise<void> {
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
  const rows = await Friendship.find(
    { userIds: viewer, status: "accepted" },
    { userIds: 1 },
  ).lean();
  const friendIds = rows.flatMap((r) =>
    r.userIds.filter((id) => !id.equals(viewer)),
  );
  const users = await User.find(
    { _id: { $in: friendIds }, ...NOT_DELETED },
    { displayName: 1, username: 1 },
  ).lean();
  return users
    .map((u) => ({
      id: u._id.toString(),
      displayName: u.displayName,
      username: u.username,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** `taggedCount`: Moments the sender tagged you in while waiting for you to accept (spec 0006 AC-12). Never a title or content. */
export type IncomingRequest = FriendView & { taggedCount: number };
export type FriendRequests = {
  incoming: IncomingRequest[];
  outgoing: FriendView[];
};

/** Pending requests in both directions, for the friends screen. */
export async function listRequests(viewerId: string): Promise<FriendRequests> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");

  await connectDb();
  const rows = await Friendship.find({ userIds: viewer, status: "pending" })
    .sort({ createdAt: -1 })
    .lean();
  const otherOf = (r: (typeof rows)[number]) =>
    r.userIds.find((id) => !id.equals(viewer))!;
  const users = await User.find(
    { _id: { $in: rows.map(otherOf) }, ...NOT_DELETED },
    { displayName: 1, username: 1 },
  ).lean();
  const found = new Map(users.map((u) => [u._id.toString(), u]));
  const view = (r: (typeof rows)[number]): FriendView => ({
    id: otherOf(r).toString(),
    displayName: found.get(otherOf(r).toString())?.displayName ?? "Someone",
    username: found.get(otherOf(r).toString())?.username ?? "",
  });

  const tagged = await countTagsBy(viewerId);
  return {
    incoming: rows
      .filter((r) => !r.requesterId.equals(viewer))
      .map((r) => ({
        ...view(r),
        taggedCount: tagged.get(otherOf(r).toString()) ?? 0,
      })),
    outgoing: rows.filter((r) => r.requesterId.equals(viewer)).map(view),
  };
}

/** AC-4 (spec 0005). Pending requests other people sent to the viewer. */
export async function countIncomingRequests(viewerId: string): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) return 0;

  await connectDb();
  // deleted:ok rows of a deleted account are archived and removed (spec 0021), so no deleted person is reached through them
  return Friendship.countDocuments({
    userIds: viewer,
    status: "pending",
    requesterId: { $ne: viewer },
  });
}

/** Where the viewer and another person stand: drives the lookup result and the invite landing panel. */
export async function friendStatusWith(
  viewerId: string,
  otherId: string,
): Promise<FriendStatusWith> {
  const viewer = parseObjectId(viewerId);
  const other = parseObjectId(otherId);
  if (!viewer || !other || viewer.equals(other))
    throw new DataError("NOT_FOUND");

  await connectDb();
  const { pairKey } = friendshipPair(viewer.toString(), other.toString());
  // deleted:ok Friendship rows of a deleted account are archived and removed (spec 0021), so a deleted person is "none".
  const row = await Friendship.findOne(
    { pairKey },
    { status: 1, requesterId: 1 },
  ).lean();
  if (!row) return "none";
  if (row.status === "accepted") return "accepted";
  return row.requesterId.equals(viewer) ? "sent" : "received";
}

/** Which of these people are accepted friends of `personId`? Used to check tags and mentions. */
export async function acceptedFriendsAmong(
  personId: Types.ObjectId,
  candidates: Types.ObjectId[],
): Promise<Set<string>> {
  if (candidates.length === 0) return new Set();
  const pairKeys = candidates.map(
    (c) => friendshipPair(personId.toString(), c.toString()).pairKey,
  );
  // deleted:ok rows of a deleted account are archived and removed (spec 0021), so no deleted person is reached through them
  const rows = await Friendship.find(
    { pairKey: { $in: pairKeys }, status: "accepted" },
    { userIds: 1 },
  ).lean();
  return new Set(
    rows
      .flatMap((r) => r.userIds.map(String))
      .filter((id) => id !== personId.toString()),
  );
}

/** One person in a Circle search (spec 0016 AC-8). `status` is where they stand with the viewer. */
export type PersonResult = PersonView & {
  username: string;
  status: FriendStatusWith;
};

/**
 * Spec 0016 AC-8, widened later. Every word typed must appear somewhere in the person's username, display name or full
 * name ("khad" finds "Abhilash Khadanga", "abhi kha" too), never the viewer, at most `SEARCH.maxResults` in all.
 * People where a word starts the name or a name part come first. The words are escaped before they reach the pattern,
 * and the scan is capped; at family scale a regex over the users is fine. Fewer than `SEARCH.minChars` characters gives
 * no one.
 */
export async function searchPeople(
  viewerId: string,
  query: string,
): Promise<PersonResult[]> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const text = (typeof query === "string" ? query : "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  if (text.length < SEARCH.minChars || text.length > 100) return [];
  const words = text
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((w) => w.slice(0, 40));
  const escapeRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  await connectDb();
  const found = await User.find(
    {
      _id: { $ne: viewer },
      ...NOT_PENDING,
      ...NOT_DELETED,
      $and: words.map((w) => ({
        $or: ["username", "displayName", "fullName"].map((field) => ({
          [field]: { $regex: escapeRe(w), $options: "i" },
        })),
      })),
    },
    { displayName: 1, username: 1, fullName: 1 },
  )
    .limit(100)
    .lean();

  // Rank: a word starts a name (2), starts a part of a name (1), or sits inside one (0).
  const rank = (u: { username: string; displayName: string; fullName?: string | null }) => {
    const names = [u.username, u.displayName, u.fullName ?? ""].map((n) => n.toLowerCase());
    let best = 0;
    for (const w of words) {
      for (const n of names) {
        if (n.startsWith(w)) best = Math.max(best, 2);
        else if (n.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(w))) best = Math.max(best, 1);
      }
    }
    return best;
  };
  const users = found
    .map((u) => ({ u, r: rank(u) }))
    .sort((x, y) => y.r - x.r || x.u.displayName.localeCompare(y.u.displayName))
    .slice(0, SEARCH.maxResults)
    .map(({ u }) => u);
  if (users.length === 0) return [];

  const pairs = new Map(
    users.map((u) => [
      friendshipPair(viewer.toString(), u._id.toString()).pairKey,
      u._id.toString(),
    ]),
  );
  // deleted:ok rows of a deleted account are archived and removed (spec 0021), so no deleted person is reached through them
  const rows = await Friendship.find(
    { pairKey: { $in: [...pairs.keys()] } },
    { pairKey: 1, status: 1, requesterId: 1 },
  ).lean();
  const status = new Map<string, FriendStatusWith>();
  for (const row of rows) {
    const other = pairs.get(row.pairKey);
    if (!other) continue;
    status.set(
      other,
      row.status === "accepted"
        ? "accepted"
        : row.requesterId.equals(viewer)
          ? "sent"
          : "received",
    );
  }
  return users.map((u) => ({
    id: u._id.toString(),
    displayName: u.displayName,
    username: u.username,
    status: status.get(u._id.toString()) ?? "none",
  }));
}

/** Spec 0016 AC-4. How many people are in the viewer's Circle. */
export async function countCircle(viewerId: string): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  await connectDb();
  // deleted:ok rows of a deleted account are archived and removed (spec 0021), so no deleted person is reached through them
  return Friendship.countDocuments({ userIds: viewer, status: "accepted" });
}

/**
 * Spec 0016 AC-10. One friend, for their profile. Anyone who is not an accepted friend (a stranger, a pending request,
 * a former friend, yourself, an unknown id) is the same NOT_FOUND, so the answer never says who exists.
 */
export async function getFriend(
  viewerId: string,
  friendId: string,
): Promise<FriendView> {
  const viewer = parseObjectId(viewerId);
  const friend = parseObjectId(friendId);
  if (!viewer || !friend || viewer.equals(friend))
    throw new DataError("NOT_FOUND");
  await connectDb();
  const { pairKey } = friendshipPair(viewer.toString(), friend.toString());
  const row = await Friendship.findOne(
    { pairKey, status: "accepted" },
    { _id: 1 },
  ).lean();
  if (!row) throw new DataError("NOT_FOUND");
  const user = await User.findOne(
    { _id: friend, ...NOT_DELETED },
    { displayName: 1, username: 1 },
  ).lean();
  if (!user) throw new DataError("NOT_FOUND");
  return {
    id: user._id.toString(),
    displayName: user.displayName,
    username: user.username,
  };
}
