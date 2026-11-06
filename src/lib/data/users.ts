import "server-only";
import { connectDb } from "@/lib/db";
import { Friendship } from "@/models/friendship";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { markInviteUsedBy, redeemInvite, releaseInvite } from "./invites";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import { friendshipPair, isValidDisplayName, isValidPassword, isValidUsername, normalizeUsername } from "./rules";
import { assertNotThrottled, ipKey, recordFailure, userKey } from "./throttle";

export type CreateUserInput = {
  username: string;
  displayName: string;
  password: string;
  /** The raw token from an invite link (AC-11). */
  inviteToken?: string;
};
export type CreatedUser = { id: string; sessionVersion: number };

/**
 * Public. AC-1: the username is unique ignoring case. The per IP sign up limit is
 * the sign in spec's (`signupAttempts`), so it is checked by the sign up action.
 *
 * AC-11: with an invite token, the invite is used up first (one conditional update), then the
 * account and an accepted friendship with the inviter are created. If either step fails the
 * invite is given back, so a typo or a taken username does not burn the link. A refused invite
 * throws INVITE_USED, INVITE_CANCELLED, INVITE_EXPIRED or INVITE_INVALID and creates nothing.
 */
export async function createUser(input: CreateUserInput): Promise<CreatedUser> {
  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) throw new DataError("INVALID_USERNAME");
  if (!isValidDisplayName(input.displayName)) throw new DataError("INVALID_DISPLAY_NAME");
  if (!isValidPassword(input.password)) throw new DataError("INVALID_PASSWORD");

  await connectDb();
  // Hash first: it is the slow step, and the invite should be held for as short a time as possible.
  const passwordHash = await hashPassword(input.password);
  const invite = input.inviteToken === undefined ? null : await redeemInvite(input.inviteToken);

  let user;
  try {
    user = await User.create({ username, displayName: input.displayName.trim(), passwordHash });
  } catch (error) {
    if (invite) await releaseInvite(invite.id);
    if (isDuplicateKey(error)) throw new DataError("USERNAME_TAKEN");
    throw error;
  }

  if (invite) {
    try {
      // The newcomer is brand new, so no friendship row can exist for this pair yet.
      const { userIds, pairKey } = friendshipPair(invite.inviterId.toString(), user._id.toString());
      const now = new Date();
      await Friendship.create({ userIds, pairKey, requesterId: invite.inviterId, status: "accepted", createdAt: now, respondedAt: now });
      await markInviteUsedBy(invite.id, user._id);
    } catch (error) {
      // No half made account: take it back and give the invite back.
      await User.deleteOne({ _id: user._id });
      await releaseInvite(invite.id);
      throw error;
    }
  }

  return { id: user._id.toString(), sessionVersion: user.sessionVersion };
}

export type VerifiedLogin = { id: string; sessionVersion: number };

/**
 * Public, throttled (AC-13). A wrong username and a wrong password give the same
 * error and take a similar time. Failures are recorded against the IP and the
 * username; refused attempts are not (they never reach the password check).
 */
export async function verifyLogin(input: { username: string; password: string; ip: string }): Promise<VerifiedLogin> {
  const username = normalizeUsername(input.username);
  const keys = [ipKey(input.ip), userKey(username)];

  await assertNotThrottled(keys);
  await connectDb();

  // Oversized passwords are refused before hashing so they cannot be used to burn CPU.
  const user = isValidUsername(username) && isValidPassword(input.password) ? await User.findOne({ username }) : null;

  const ok = user ? await verifyPassword(user.passwordHash, input.password) : await verifyAgainstDummy(input.password);

  if (!user || !ok) {
    await recordFailure(keys);
    throw new DataError("INVALID_CREDENTIALS");
  }

  await User.updateOne({ _id: user._id }, { $set: { lastSeenAt: new Date() } });
  return { id: user._id.toString(), sessionVersion: user.sessionVersion };
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;
}
