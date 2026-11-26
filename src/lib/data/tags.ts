import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Friendship } from "@/models/friendship";
import { Invite } from "@/models/invite";
import { Moment } from "@/models/moment";
import { parseObjectId } from "./ids";
import { notify } from "./notify";
import { friendshipPair } from "./rules";

// Pending tags (spec 0006). An author can tag a person they have sent a friend request to. The
// person is kept in `pendingCompanionIds`, which gives no access. They become a Companion when the
// request is accepted, and the tag is dropped when it is declined, cancelled or the pair unfriends.
//
// This file must not import friends.ts or moments.ts: friends.ts calls `onFriendshipChanged` below
// and moments.ts already imports friends.ts, so either import would make a cycle.

export type Taggable = {
  friends: string[];
  pending: string[];
  invalid: string[];
};

/**
 * AC-10. Sorts the people an author wants to tag. Accepted friends become Companions, a person the
 * author has a pending request to becomes a pending tag, anything else (a stranger, a request the
 * author received, a malformed id) is invalid. The author, if listed, is ignored. Each id appears once.
 */
export async function classifyTaggable(
  authorId: string,
  ids: readonly unknown[],
): Promise<Taggable> {
  const author = parseObjectId(authorId);
  const result: Taggable = { friends: [], pending: [], invalid: [] };
  if (!author) return { ...result, invalid: ids.map(String) };

  const seen = new Set<string>();
  const candidates: Types.ObjectId[] = [];
  for (const raw of ids) {
    const id = parseObjectId(raw);
    if (!id) {
      result.invalid.push(String(raw));
      continue;
    }
    if (id.equals(author) || seen.has(id.toString())) continue;
    seen.add(id.toString());
    candidates.push(id);
  }
  if (candidates.length === 0) return result;

  await connectDb();
  const keys = new Map(
    candidates.map((c) => [
      friendshipPair(author.toString(), c.toString()).pairKey,
      c.toString(),
    ]),
  );
  // deleted:ok rows of a deleted account are archived and removed (spec 0021), so no deleted person is reached through them
  const rows = await Friendship.find(
    { pairKey: { $in: [...keys.keys()] } },
    { pairKey: 1, status: 1, requesterId: 1 },
  ).lean();
  const byPerson = new Map(rows.map((r) => [keys.get(r.pairKey)!, r]));

  for (const id of candidates) {
    const row = byPerson.get(id.toString());
    if (row?.status === "accepted") result.friends.push(id.toString());
    else if (row?.status === "pending" && row.requesterId.equals(author))
      result.pending.push(id.toString());
    else result.invalid.push(id.toString());
  }
  return result;
}

/**
 * AC-11. Moves `personId` from pending to Companion on each of the author's Moments that tagged
 * them, if the friendship is accepted. No friendship row means the tags are dropped, and a request
 * that is still pending leaves them alone. Each Moment is moved by one conditional update and a
 * "tagged" notification is written only when that update changed it, so two runs at once notify once.
 */
export async function resolvePendingTags(
  authorId: string,
  personId: string,
): Promise<void> {
  const author = parseObjectId(authorId);
  const person = parseObjectId(personId);
  if (!author || !person || author.equals(person)) return;

  await connectDb();
  const { pairKey } = friendshipPair(author.toString(), person.toString());
  // deleted:ok rows of a deleted account are archived and removed (spec 0021), so no deleted person is reached through them
  const row = await Friendship.findOne({ pairKey }, { status: 1 }).lean();
  if (!row) {
    await Moment.updateMany(
      { authorId: author, pendingCompanionIds: person },
      { $pull: { pendingCompanionIds: person } },
    );
    return;
  }
  if (row.status !== "accepted") return;

  const tagged = await Moment.find(
    { authorId: author, pendingCompanionIds: person },
    { _id: 1 },
  ).lean();
  for (const { _id } of tagged) {
    const moved = await Moment.findOneAndUpdate(
      { _id, pendingCompanionIds: person },
      {
        $pull: { pendingCompanionIds: person },
        $addToSet: { companionIds: person },
      },
      { projection: { _id: 1 } },
    ).lean();
    if (moved)
      await notify([
        {
          recipientId: person,
          type: "tagged_companion",
          actorId: author,
          momentId: _id,
        },
      ]);
  }
}

/**
 * Spec 0020 AC-8. A person invited by email while being tagged becomes a Companion when the invite they used is
 * confirmed. Moves the invite out of the Moment's pending invites and the person into its Companions with one
 * conditional update, so running it twice does nothing the second time, and writes the "tagged" notification
 * only when the update changed the Moment. A deleted Moment, or an invite with no Moment, does nothing.
 */
export async function resolveInviteTag(
  inviteId: Types.ObjectId,
  personId: Types.ObjectId,
): Promise<void> {
  await connectDb();
  const invite = await Invite.findById(inviteId, {
    momentId: 1,
    inviterId: 1,
  }).lean();
  if (!invite?.momentId) return;

  const moved = await Moment.findOneAndUpdate(
    {
      _id: invite.momentId,
      authorId: invite.inviterId,
      pendingInviteIds: inviteId,
    },
    {
      $pull: { pendingInviteIds: inviteId },
      $addToSet: { companionIds: personId },
    },
    { projection: { _id: 1 } },
  ).lean();
  if (moved)
    await notify([
      {
        recipientId: personId,
        type: "tagged_companion",
        actorId: invite.inviterId,
        momentId: moved._id,
      },
    ]);
}

/** AC-11. Removes each person from the other's pending lists, since either could have sent the request. */
export async function dropPendingTags(a: string, b: string): Promise<void> {
  const first = parseObjectId(a);
  const second = parseObjectId(b);
  if (!first || !second) return;

  await connectDb();
  await Promise.all([
    Moment.updateMany(
      { authorId: first, pendingCompanionIds: second },
      { $pull: { pendingCompanionIds: second } },
    ),
    Moment.updateMany(
      { authorId: second, pendingCompanionIds: first },
      { $pull: { pendingCompanionIds: first } },
    ),
  ]);
}

export type FriendshipOutcome = "accepted" | "ended";

/**
 * Called by friends.ts after the friendship change is saved. `accepted` resolves pending tags both
 * ways (a crossing request can leave tags on both sides); `ended` (decline, cancel, unfriend) drops
 * them. A failure is logged by type only and swallowed: the friendship is already saved, and the
 * repair functions below catch what this missed.
 */
export async function onFriendshipChanged(
  a: string,
  b: string,
  outcome: FriendshipOutcome,
): Promise<void> {
  try {
    if (outcome === "accepted") {
      await resolvePendingTags(a, b);
      await resolvePendingTags(b, a);
    } else {
      await dropPendingTags(a, b);
    }
  } catch (error) {
    console.error(
      "pending tag update failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
}

/** Repair for an author: applies the same rule as `resolvePendingTags` to every person still pending. Run when the author opens New Moment or one of their Moments. */
export async function repairPendingTags(authorId: string): Promise<void> {
  const author = parseObjectId(authorId);
  if (!author) return;
  try {
    await connectDb();
    const rows = await Moment.find(
      { authorId: author, "pendingCompanionIds.0": { $exists: true } },
      { pendingCompanionIds: 1 },
    ).lean();
    const people = new Set(
      rows.flatMap((r) => r.pendingCompanionIds.map(String)),
    );
    for (const person of people) await resolvePendingTags(authorId, person);
  } catch (error) {
    console.error(
      "pending tag repair failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
}

/** Repair for a person: run when they open Circle. Looks at every author who tagged them. */
export async function repairPendingTagsFor(personId: string): Promise<void> {
  const person = parseObjectId(personId);
  if (!person) return;
  try {
    await connectDb();
    const authors = await Moment.distinct("authorId", {
      pendingCompanionIds: person,
    });
    for (const author of authors)
      await resolvePendingTags(String(author), personId);
  } catch (error) {
    console.error(
      "pending tag repair failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
}

/** AC-12. How many Moments each author has tagged this person in as pending, by author id. One grouped query. */
export async function countTagsBy(
  personId: string,
): Promise<Map<string, number>> {
  const person = parseObjectId(personId);
  if (!person) return new Map();
  await connectDb();
  const rows = await Moment.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { pendingCompanionIds: person } },
    { $group: { _id: "$authorId", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.count]));
}
