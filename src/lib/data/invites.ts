import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Invite } from "@/models/invite";
import { User } from "@/models/user";
import { DataError } from "./errors";
import type { PersonView } from "./friends";
import { parseObjectId } from "./ids";
import { INVITE_OPEN_MAX, LIFETIME } from "./rules";
import { generateToken, hashToken, looksLikeToken } from "./tokens";

// AC-11. An invite is for someone not yet in the app. It works once, for 7 days, and its inviter
// can cancel it. Signing up through it is `createUser` with an invite token (users.ts).

export type CreatedInvite = {
  id: string;
  /** The raw token for the link. Shown once, never stored. */
  token: string;
  expiresAt: Date;
};

/** One definition of "open", shared by the cap and the list so they cannot drift (spec 0005). */
function openInviteFilter(inviterId: Types.ObjectId, now: Date) {
  return { inviterId, usedAt: null, cancelledAt: null, expiresAt: { $gt: now } };
}

/**
 * AC-6 (spec 0005). A person holds at most 5 open links. The count and the write are two steps, so
 * two creates at the same moment may reach 6; that is accepted for a family app.
 */
export async function createInvite(viewerId: string): Promise<CreatedInvite> {
  const inviterId = parseObjectId(viewerId);
  if (!inviterId) throw new DataError("NOT_FOUND");

  await connectDb();
  const open = await Invite.countDocuments(openInviteFilter(inviterId, new Date()));
  if (open >= INVITE_OPEN_MAX) throw new DataError("INVITE_LIMIT");

  const token = generateToken();
  const now = Date.now();
  const invite = await Invite.create({
    tokenHash: hashToken(token),
    inviterId,
    createdAt: new Date(now),
    expiresAt: new Date(now + LIFETIME.inviteMs),
  });
  return { id: invite._id.toString(), token, expiresAt: invite.expiresAt };
}

export type OpenInvite = { id: string; createdAt: Date; expiresAt: Date };

/** AC-7 (spec 0005). Never returns a token or a hash: the raw token is not stored at all. */
export async function listOpenInvites(viewerId: string): Promise<OpenInvite[]> {
  const inviterId = parseObjectId(viewerId);
  if (!inviterId) throw new DataError("NOT_FOUND");

  await connectDb();
  const rows = await Invite.find(openInviteFilter(inviterId, new Date()), { createdAt: 1, expiresAt: 1 })
    .sort({ createdAt: -1 })
    .lean();
  return rows.map((r) => ({ id: r._id.toString(), createdAt: r.createdAt, expiresAt: r.expiresAt }));
}

/** Only the inviter, and only while the link is still unused. Anything else is NOT_FOUND. */
export async function cancelInvite(viewerId: string, inviteId: string): Promise<void> {
  const inviterId = parseObjectId(viewerId);
  const id = parseObjectId(inviteId);
  if (!inviterId || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const result = await Invite.updateOne(
    { _id: id, inviterId, usedAt: null, cancelledAt: null },
    { $set: { cancelledAt: new Date() } },
  );
  if (result.matchedCount === 0) throw new DataError("NOT_FOUND");
}

/**
 * Public. Reads a link without using it, so the sign up page can say who invited you, or why the
 * link does not work. Throws INVITE_USED, INVITE_CANCELLED, INVITE_EXPIRED or INVITE_INVALID.
 */
export async function checkInvite(rawToken: string): Promise<{ inviter: PersonView }> {
  if (!looksLikeToken(rawToken)) throw new DataError("INVITE_INVALID");

  await connectDb();
  const invite = await Invite.findOne({ tokenHash: hashToken(rawToken) }).lean();
  if (!invite) throw new DataError("INVITE_INVALID");
  throwIfUnusable(invite);

  const inviter = await User.findById(invite.inviterId, { displayName: 1 }).lean();
  if (!inviter) throw new DataError("INVITE_INVALID");
  return { inviter: { id: inviter._id.toString(), displayName: inviter.displayName } };
}

export type RedeemedInvite = { id: Types.ObjectId; inviterId: Types.ObjectId };

/**
 * Marks the invite used with one conditional update, so two people opening the same link at the
 * same moment cannot both get in. If the account then cannot be created, call `releaseInvite`.
 */
export async function redeemInvite(rawToken: string): Promise<RedeemedInvite> {
  if (!looksLikeToken(rawToken)) throw new DataError("INVITE_INVALID");

  await connectDb();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const invite = await Invite.findOneAndUpdate(
    { tokenHash, usedAt: null, cancelledAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { projection: { inviterId: 1 } },
  );
  if (invite) return { id: invite._id, inviterId: invite.inviterId };

  // Not usable: say why. Used wins over cancelled, which wins over expired.
  const row = await Invite.findOne({ tokenHash }).lean();
  if (!row) throw new DataError("INVITE_INVALID");
  throwIfUnusable(row);
  throw new DataError("INVITE_INVALID"); // only if it became usable again in between, which cannot happen
}

/** Undo `redeemInvite` when the account could not be created. */
export async function releaseInvite(inviteId: Types.ObjectId): Promise<void> {
  await Invite.updateOne({ _id: inviteId }, { $unset: { usedAt: 1, usedById: 1 } });
}

export async function markInviteUsedBy(inviteId: Types.ObjectId, userId: Types.ObjectId): Promise<void> {
  await Invite.updateOne({ _id: inviteId }, { $set: { usedById: userId } });
}

function throwIfUnusable(invite: { usedAt?: Date | null; cancelledAt?: Date | null; expiresAt: Date }): void {
  if (invite.usedAt) throw new DataError("INVITE_USED");
  if (invite.cancelledAt) throw new DataError("INVITE_CANCELLED");
  if (invite.expiresAt.getTime() <= Date.now()) throw new DataError("INVITE_EXPIRED");
}
