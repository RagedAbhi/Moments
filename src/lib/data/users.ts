import "server-only";
import { connectDb } from "@/lib/db";
import { Friendship } from "@/models/friendship";
import { User } from "@/models/user";
import { isEmailConfirmedElsewhere } from "./account";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { markInviteUsedBy, redeemInvite, releaseInvite } from "./invites";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import {
  LIFETIME,
  friendshipPair,
  isValidDisplayName,
  isValidEmail,
  isValidPassword,
  isValidUsername,
  maskEmail,
  normalizeEmail,
  normalizeUsername,
} from "./rules";
import { assertNotThrottled, ipKey, recordFailure, userKey } from "./throttle";

export type CreateUserInput = {
  username: string;
  displayName: string;
  password: string;
  /**
   * Spec 0017 AC-1. Sign up always gives one, and the account is then pending until it is confirmed.
   * Left out, the account is made active with no email (only tests and old accounts look like that).
   */
  email?: string;
  /** The raw token from an invite link (AC-11). */
  inviteToken?: string;
};
export type CreatedUser = {
  id: string;
  sessionVersion: number;
  /** True when the email still has to be confirmed before the person can sign in (spec 0017 AC-2). */
  pending: boolean;
  /** The normalized address, when one was given. */
  email?: string;
};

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

  let email: string | undefined;
  if (input.email !== undefined) {
    email = normalizeEmail(input.email);
    if (!isValidEmail(email)) throw new DataError("INVALID_EMAIL");
  }

  await connectDb();
  // Spec 0017 AC-3: only a CONFIRMED address on another account blocks this one.
  if (email && (await isEmailConfirmedElsewhere(email))) throw new DataError("EMAIL_TAKEN");

  // Hash first: it is the slow step, and the invite should be held for as short a time as possible.
  const passwordHash = await hashPassword(input.password);
  const invite = input.inviteToken === undefined ? null : await redeemInvite(input.inviteToken);

  // Spec 0017: an account with an email is pending until it is confirmed. It owns nothing, so an invite's
  // friendship waits for the confirmation (`pendingInviterId`, used by `verifyEmail`).
  const pending = email !== undefined;
  let user;
  try {
    user = await User.create({
      username,
      displayName: input.displayName.trim(),
      passwordHash,
      ...(pending
        ? {
            email,
            pendingUntil: new Date(Date.now() + LIFETIME.pendingAccountMs),
            ...(invite ? { pendingInviterId: invite.inviterId } : {}),
          }
        : {}),
    });
  } catch (error) {
    if (invite) await releaseInvite(invite.id);
    if (isDuplicateKey(error)) throw new DataError("USERNAME_TAKEN");
    throw error;
  }

  if (invite) {
    try {
      if (!pending) {
        // The newcomer is brand new, so no friendship row can exist for this pair yet.
        const { userIds, pairKey } = friendshipPair(invite.inviterId.toString(), user._id.toString());
        const now = new Date();
        await Friendship.create({ userIds, pairKey, requesterId: invite.inviterId, status: "accepted", createdAt: now, respondedAt: now });
      }
      await markInviteUsedBy(invite.id, user._id);
    } catch (error) {
      // No half made account: take it back and give the invite back.
      await User.deleteOne({ _id: user._id });
      await releaseInvite(invite.id);
      throw error;
    }
  }

  return { id: user._id.toString(), sessionVersion: user.sessionVersion, pending, ...(email ? { email } : {}) };
}

export type VerifiedLogin = { pending?: false; id: string; sessionVersion: number };
/** Spec 0017 AC-4: the right password, but the email is not confirmed yet. No session is made for this. */
export type PendingLogin = { pending: true; id: string; username: string; maskedEmail: string };

/**
 * Public, throttled (AC-13). A wrong username and a wrong password give the same
 * error and take a similar time. Failures are recorded against the IP and the
 * username; refused attempts are not (they never reach the password check).
 * Spec 0017 AC-4: a pending account with the right password gets the `PendingLogin` result, not a
 * session, and it is not counted as a failure.
 */
export async function verifyLogin(input: { username: string; password: string; ip: string }): Promise<VerifiedLogin | PendingLogin> {
  return checkCredentials(input);
}

/**
 * The shared, throttled password check. `verifyLogin` and `changePendingEmail` both use it so they
 * share one limit and one wrong credentials answer.
 */
export async function checkCredentials(input: { username: string; password: string; ip: string }): Promise<VerifiedLogin | PendingLogin> {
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

  if (user.pendingUntil) {
    return { pending: true, id: user._id.toString(), username: user.username, maskedEmail: maskEmail(user.email ?? "") };
  }

  await User.updateOne({ _id: user._id }, { $set: { lastSeenAt: new Date() } });
  return { id: user._id.toString(), sessionVersion: user.sessionVersion };
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;
}

/**
 * Spec 0018 AC-19. Changes the display name. The name is checked by the same rule as sign up (1 to 40
 * characters after trimming, no control characters). An unknown id is NOT_FOUND. Returns the saved name.
 */
export async function changeDisplayName(userId: string, displayName: string): Promise<string> {
  if (!isValidDisplayName(displayName)) throw new DataError("INVALID_DISPLAY_NAME");
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const trimmed = displayName.trim();
  const result = await User.updateOne({ _id: id }, { $set: { displayName: trimmed } });
  if (result.matchedCount === 0) throw new DataError("NOT_FOUND");
  return trimmed;
}
