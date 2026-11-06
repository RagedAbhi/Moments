import "server-only";
import { connectDb } from "@/lib/db";
import { EmailToken } from "@/models/email-token";
import { Friendship } from "@/models/friendship";
import { SignupAttempt } from "@/models/signup-attempt";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { LIFETIME, THROTTLE, friendshipPair } from "./rules";
import { consumeRate, friendResetKey } from "./throttle";
import { generateToken, hashToken } from "./tokens";

// Pieces of the sign up and recovery flows that spec 0003 adds on top of the 0002 data layer.

/**
 * AC-2. Written before the account is made and counted straight away, so parallel sign ups
 * cannot slip past the limit. The caller calls `releaseSignup` if the sign up then fails.
 */
export async function reserveSignup(ip: string): Promise<string> {
  await connectDb();
  const row = await SignupAttempt.create({ ip, at: new Date() });
  const since = new Date(Date.now() - THROTTLE.signupWindowMs);
  // Count only rows made before this one (ids grow with time), so parallel sign ups each get a clear rank.
  const count = await SignupAttempt.countDocuments({ ip, at: { $gte: since }, _id: { $lte: row._id } });
  if (count > THROTTLE.signupsMax) {
    await SignupAttempt.deleteOne({ _id: row._id });
    throw new DataError("TOO_MANY_SIGNUPS");
  }
  return row._id.toString();
}

export async function releaseSignup(reservationId: string): Promise<void> {
  await connectDb();
  await SignupAttempt.deleteOne({ _id: reservationId });
}

/**
 * AC-10. An accepted friend makes a reset link for someone with no verified email. One wording
 * for every refusal (not a friend, or the person has a verified email), so the answer reveals
 * nothing about email state. Returns the raw token, to be shown once. A new link replaces any earlier one.
 */
export async function createFriendReset(viewerId: string, targetId: string): Promise<{ token: string }> {
  const viewer = parseObjectId(viewerId);
  const target = parseObjectId(targetId);
  if (!viewer || !target || viewer.equals(target)) throw new DataError("CANNOT_HELP");

  await connectDb();
  await consumeRate(friendResetKey(viewerId), THROTTLE.friendResetsMax);

  const { pairKey } = friendshipPair(viewerId, targetId);
  const friends = await Friendship.exists({ pairKey, status: "accepted" });
  const person = await User.findById(target, { emailVerifiedAt: 1 }).lean();
  if (!friends || !person || person.emailVerifiedAt) throw new DataError("CANNOT_HELP");

  await EmailToken.deleteMany({ userId: target, purpose: "friend_reset" });
  const token = generateToken();
  await EmailToken.create({
    userId: target,
    purpose: "friend_reset",
    tokenHash: hashToken(token),
    issuedById: viewer,
    expiresAt: new Date(Date.now() + LIFETIME.friendResetTokenMs),
  });
  return { token };
}

/**
 * The "can help" flag for a friend's row: yes or no only, never why (0003 AC-10).
 * True when they are an accepted friend with no verified email.
 */
export async function canHelpReset(viewerId: string, targetId: string): Promise<boolean> {
  const target = parseObjectId(targetId);
  if (!target || !parseObjectId(viewerId)) return false;
  await connectDb();
  const { pairKey } = friendshipPair(viewerId, targetId);
  const [friends, person] = await Promise.all([
    Friendship.exists({ pairKey, status: "accepted" }),
    User.findById(target, { emailVerifiedAt: 1 }).lean(),
  ]);
  return Boolean(friends && person && !person.emailVerifiedAt);
}

export type ResetNotice = { byName: string; at: Date };

/** AC-11: the name is looked up now, so a renamed friend shows their current name. */
export async function getResetNotice(viewerId: string): Promise<ResetNotice | null> {
  const id = parseObjectId(viewerId);
  if (!id) return null;
  await connectDb();
  const user = await User.findById(id, { passwordReset: 1 }).lean();
  const reset = user?.passwordReset;
  if (!reset?.byId || !reset.at) return null;
  const by = await User.findById(reset.byId, { displayName: 1 }).lean();
  return { byName: by?.displayName ?? "a friend", at: reset.at };
}

export async function dismissResetNotice(viewerId: string): Promise<void> {
  const id = parseObjectId(viewerId);
  if (!id) return;
  await connectDb();
  await User.updateOne({ _id: id }, { $unset: { passwordReset: 1 } });
}

export type EmailStatus = { email: string | null; verified: boolean; pendingAddress: string | null };

/** Settings: the saved address, and a change waiting for its link to be opened. */
export async function getEmailStatus(viewerId: string): Promise<EmailStatus> {
  const id = parseObjectId(viewerId);
  if (!id) return { email: null, verified: false, pendingAddress: null };
  await connectDb();
  const [user, pending] = await Promise.all([
    User.findById(id, { email: 1, emailVerifiedAt: 1 }).lean(),
    EmailToken.findOne({ userId: id, purpose: "verify", expiresAt: { $gt: new Date() } }, { email: 1 }).lean(),
  ]);
  return {
    email: user?.email ?? null,
    verified: Boolean(user?.email && user.emailVerifiedAt),
    pendingAddress: pending?.email ?? null,
  };
}

/** Bump the version so every device but the one that asks (it gets a new cookie) is signed out (AC-14). */
export async function bumpSessionVersion(viewerId: string): Promise<{ sessionVersion: number }> {
  const id = parseObjectId(viewerId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const user = await User.findByIdAndUpdate(id, { $inc: { sessionVersion: 1 } }, { returnDocument: "after", projection: { sessionVersion: 1 } });
  if (!user) throw new DataError("NOT_FOUND");
  return { sessionVersion: user.sessionVersion };
}

/** For the session check: one indexed lookup by id (0003 verifySession). */
export async function findSessionUser(userId: string): Promise<{ id: string; displayName: string; username: string; sessionVersion: number } | null> {
  const id = parseObjectId(userId);
  if (!id) return null;
  await connectDb();
  const user = await User.findById(id, { displayName: 1, username: 1, sessionVersion: 1 }).lean();
  return user
    ? { id: user._id.toString(), displayName: user.displayName, username: user.username, sessionVersion: user.sessionVersion }
    : null;
}
