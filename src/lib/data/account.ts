import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { EmailToken, type EmailTokenPurpose } from "@/models/email-token";
import { Friendship } from "@/models/friendship";
import { Invite } from "@/models/invite";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { NOT_DELETED } from "./friends";
import { parseObjectId } from "./ids";
import { notify } from "./notify";
import { hashPassword, verifyPassword } from "./password";
import { resolveInviteTag } from "./tags";
import {
  LIFETIME,
  THROTTLE,
  friendshipPair,
  isValidEmail,
  isValidPassword,
  isValidUsername,
  normalizeEmail,
  normalizeUsername,
} from "./rules";
import {
  assertNotThrottled,
  consumeRate,
  mailUserKey,
  passwordKey,
  recordFailure,
  resendIpKey,
  resetIpKey,
} from "./throttle";
import { generateToken, hashToken, looksLikeToken } from "./tokens";

/**
 * Spec 0017 AC-3, AC-13. Is this address already CONFIRMED on another account? An address that only sits
 * unconfirmed on a pending account does not count, so it cannot block its real owner. The same date
 * condition as the partial unique index is used so the index serves this lookup.
 */
export async function isEmailConfirmedElsewhere(
  address: string,
  exceptUserId?: string,
): Promise<boolean> {
  await connectDb();
  const except = exceptUserId ? parseObjectId(exceptUserId) : null;
  // deleted:ok a deleted account keeps its confirmed address reserved until it is purged (spec 0021 AC-8)
  return Boolean(
    await User.exists({
      email: address,
      emailVerifiedAt: { $type: "date" },
      ...(except ? { _id: { $ne: except } } : {}),
    }),
  );
}

/**
 * Spec 0017 AC-2, AC-6. Makes the verify link for a pending account's saved address and returns the raw
 * token to mail. Replaces any earlier verify link. The link never outlives the account (`pendingUntil`).
 * Counts against the person's mail limit, 3 per 15 minutes.
 */
export async function startVerification(
  userId: string,
): Promise<{ token: string; address: string }> {
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  // deleted:ok a pending account is never a deleted one
  const user = await User.findById(id, { email: 1, pendingUntil: 1 }).lean();
  if (!user?.email || !user.pendingUntil) throw new DataError("NOT_FOUND");

  await consumeRate(mailUserKey(userId), THROTTLE.verifyMailsMax);
  return issueVerifyToken(id, user.email, user.pendingUntil);
}

async function issueVerifyToken(
  id: Types.ObjectId,
  address: string,
  pendingUntil?: Date,
): Promise<{ token: string; address: string }> {
  await EmailToken.deleteMany({ userId: id, purpose: "verify" });
  const token = generateToken();
  const life = Date.now() + LIFETIME.verifyTokenMs;
  await EmailToken.create({
    userId: id,
    purpose: "verify",
    tokenHash: hashToken(token),
    email: address,
    expiresAt: new Date(
      pendingUntil ? Math.min(life, pendingUntil.getTime()) : life,
    ),
  });
  return { token, address };
}

/**
 * Spec 0017 AC-6. Public. Always the same outcome for the screen. Returns the mail to send, or null when
 * there is nothing to send (no such person, or the account is not pending). An unknown name still uses
 * the IP limit, so the work done and the timing do not reveal which usernames exist.
 */
export async function resendVerification(input: {
  username: string;
  ip: string;
}): Promise<{ userId: string; token: string; address: string } | null> {
  await consumeRate(resendIpKey(input.ip), THROTTLE.resendIpMax);

  const name = normalizeUsername(
    typeof input.username === "string" ? input.username : "",
  );
  await connectDb();
  const user = isValidUsername(name)
    ? await User.findOne(
        { username: name, ...NOT_DELETED },
        { email: 1, pendingUntil: 1 },
      ).lean()
    : null;
  if (!user?.email || !user.pendingUntil) {
    // Same cost as a real send: one more counted row, so an unknown name is not faster.
    await consumeRate(
      mailUserKey(`unknown:${name.slice(0, 32)}`),
      THROTTLE.verifyMailsMax,
    ).catch(() => undefined);
    return null;
  }
  await consumeRate(mailUserKey(user._id.toString()), THROTTLE.verifyMailsMax);
  const made = await issueVerifyToken(user._id, user.email, user.pendingUntil);
  return { userId: user._id.toString(), ...made };
}

/**
 * Spec 0017 AC-7. Public, but it needs the password (the caller has already passed it through the shared
 * sign in check and learned the account is pending). Replaces the saved address and the link, and counts
 * against the same mail limits as a resend.
 */
export async function changePendingEmail(
  userId: string,
  input: { address: string; ip: string },
): Promise<{ token: string; address: string }> {
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  const address = normalizeEmail(
    typeof input.address === "string" ? input.address : "",
  );
  if (!isValidEmail(address)) throw new DataError("INVALID_EMAIL");

  await connectDb();
  // deleted:ok a pending account is never a deleted one
  const user = await User.findById(id, { pendingUntil: 1 }).lean();
  if (!user?.pendingUntil) throw new DataError("NOT_FOUND");
  if (await isEmailConfirmedElsewhere(address, userId))
    throw new DataError("EMAIL_TAKEN");

  await consumeRate(resendIpKey(input.ip), THROTTLE.resendIpMax);
  await consumeRate(mailUserKey(userId), THROTTLE.verifyMailsMax);
  await User.updateOne(
    { _id: id, pendingUntil: { $exists: true } },
    { $set: { email: address } },
  );
  return issueVerifyToken(id, address, user.pendingUntil);
}

// Passwords and email: change a password, add and verify an address, reset a forgotten password
// (AC-14, AC-15). These functions make and redeem tokens. Sending the mail is `src/lib/email.ts`
// (spec 0003, build task 8), which calls these and mails the raw token they return.
// If the mail cannot be sent, the caller calls `discardToken` so no usable link is left behind.

/**
 * AC-14. Needs the current password. Bumps `sessionVersion`, which signs out every other device;
 * the caller reissues the cookie for this device with the version returned here.
 * Wrong guesses are counted per person, so a stolen session cannot guess the password forever.
 */
export async function changePassword(
  viewerId: string,
  input: { current: string; next: string },
): Promise<{ sessionVersion: number }> {
  const id = parseObjectId(viewerId);
  if (!id) throw new DataError("NOT_FOUND");
  if (!isValidPassword(input.next)) throw new DataError("INVALID_PASSWORD");

  await assertNotThrottled([passwordKey(viewerId)]);
  await connectDb();
  // deleted:ok the signed in person's own account (a deleted account has no session)
  const user = await User.findById(id, { passwordHash: 1 }).lean();
  if (!user) throw new DataError("NOT_FOUND");
  await requireCurrentPassword(viewerId, user.passwordHash, input.current);

  const passwordHash = await hashPassword(input.next);
  // Conditional on the old hash, so two changes at once cannot both succeed on the same base.
  const updated = await User.findOneAndUpdate(
    { _id: id, passwordHash: user.passwordHash },
    { $set: { passwordHash }, $inc: { sessionVersion: 1 } },
    { returnDocument: "after", projection: { sessionVersion: 1 } },
  );
  if (!updated) throw new DataError("WRONG_PASSWORD"); // the password changed under us; try again
  return { sessionVersion: updated.sessionVersion };
}

/**
 * AC-15, spec 0003 AC-8. Starts adding or changing an email: needs the current password, at most
 * 3 mails per 15 minutes, and replaces any earlier pending verify link. The address is saved on the
 * account only when `verifyEmail` redeems the token. Returns the raw token to put in the mail.
 */
export async function setEmail(
  viewerId: string,
  input: { address: string; currentPassword: string },
): Promise<{ token: string; address: string }> {
  const id = parseObjectId(viewerId);
  if (!id) throw new DataError("NOT_FOUND");
  const address = normalizeEmail(
    typeof input.address === "string" ? input.address : "",
  );
  if (!isValidEmail(address)) throw new DataError("INVALID_EMAIL");

  await assertNotThrottled([passwordKey(viewerId)]);
  await connectDb();
  // deleted:ok the signed in person's own account (a deleted account has no session)
  const user = await User.findById(id, { passwordHash: 1 }).lean();
  if (!user) throw new DataError("NOT_FOUND");
  await requireCurrentPassword(
    viewerId,
    user.passwordHash,
    input.currentPassword,
  );

  await consumeRate(mailUserKey(viewerId), THROTTLE.verifyMailsMax);

  // The message never says whose address this is. The unique index is the final guard at redeem.
  // Only a confirmed address elsewhere blocks this (spec 0017 AC-3): an unconfirmed one cannot.
  if (await isEmailConfirmedElsewhere(address, viewerId))
    throw new DataError("EMAIL_TAKEN");

  return issueVerifyToken(id, address);
}

/**
 * Public. AC-15. Redeems a verify token (one conditional delete, so it works once) and saves the
 * address with `emailVerifiedAt`, together. Throws TOKEN_EXPIRED, TOKEN_INVALID, or EMAIL_TAKEN
 * when someone else verified the same address first.
 *
 * Spec 0017 AC-5, AC-10. For a pending account this is the first confirmation. In this order:
 * (1) with an inviter, make the friendship accepted (idempotent by pair key), (2) one conditional update
 * on the token's own address that confirms the email and ends the pending state, (3) tell the inviter.
 * A stale link cannot confirm an address that was replaced since, because the update names the address.
 */
export async function verifyEmail(
  rawToken: string,
): Promise<{ userId: string; firstConfirmation: boolean }> {
  const row = await redeemToken(rawToken, "verify");
  // deleted:ok the person confirming their own address
  const before = await User.findById(row.userId, {
    pendingUntil: 1,
    pendingInviterId: 1,
  }).lean();
  if (!before) throw new DataError("TOKEN_INVALID");
  const firstConfirmation = Boolean(before.pendingUntil);
  // Spec 0021 AC-16: no friendship with an inviter whose account was deleted since.
  const inviterId =
    firstConfirmation &&
    before.pendingInviterId &&
    (await User.exists({ _id: before.pendingInviterId, ...NOT_DELETED }))
      ? before.pendingInviterId
      : undefined;

  let friendshipId: Types.ObjectId | undefined;
  if (inviterId) {
    const { userIds, pairKey } = friendshipPair(
      inviterId.toString(),
      row.userId.toString(),
    );
    const now = new Date();
    const made = await Friendship.findOneAndUpdate(
      { pairKey },
      {
        $set: { status: "accepted", respondedAt: now },
        $setOnInsert: {
          userIds,
          pairKey,
          requesterId: inviterId,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: "after", projection: { _id: 1 } },
    ).lean();
    friendshipId = made?._id;
  }

  try {
    const result = await User.updateOne(
      // First confirmation: the account must still be pending with this very address. A settings change
      // replaces an earlier confirmed address, so it only needs the user.
      {
        _id: row.userId,
        ...(firstConfirmation
          ? { email: row.email, pendingUntil: { $exists: true } }
          : {}),
      },
      {
        $set: { email: row.email, emailVerifiedAt: new Date() },
        $unset: { pendingUntil: 1, pendingInviterId: 1 },
      },
    );
    if (result.matchedCount === 0) throw new DataError("TOKEN_INVALID");
  } catch (error) {
    if ((error as { code?: number })?.code === 11000)
      throw new DataError("EMAIL_TAKEN");
    throw error;
  }

  if (inviterId && friendshipId) {
    // Spec 0020 AC-8, AC-9: an invite mailed to this address tells the inviter once, "joined from your invite" (not
    // also "accepted your friend request"), and a Moment it came with now lists this person. A copied link keeps
    // the usual notice.
    const invite = await Invite.findOne(
      { usedById: row.userId },
      { email: 1 },
    ).lean();
    const type = invite?.email ? "invite_accepted" : "friend_accepted";
    await notify([
      { recipientId: inviterId, type, actorId: row.userId, friendshipId },
    ]);
    if (invite?.email) await resolveInviteTag(invite._id, row.userId);
  }
  return { userId: row.userId.toString(), firstConfirmation };
}

export type ResetRequest = { userId: string; email: string; token: string };

/**
 * Public, throttled (5 per 15 minutes per IP address). AC-15. Takes a username or an email. Returns
 * the mail to send, or null when there is nothing to send: no such person, or no verified email.
 * The caller shows the same reply either way, so the form does not reveal who has an account.
 */
export async function requestReset(input: {
  identifier: string;
  ip: string;
}): Promise<ResetRequest | null> {
  await consumeRate(resetIpKey(input.ip), THROTTLE.resetRequestsMax);

  const raw = typeof input.identifier === "string" ? input.identifier : "";
  const byEmail = raw.includes("@");
  const value = byEmail ? normalizeEmail(raw) : normalizeUsername(raw);
  if (byEmail ? !isValidEmail(value) : value.length === 0) return null;
  // Spec 0017 AC-11: an email matches confirmed addresses only, so an unconfirmed copy is never picked.
  const lookup = byEmail
    ? { email: value, emailVerifiedAt: { $type: "date" as const } }
    : { username: value };

  await connectDb();
  const user = await User.findOne(
    { ...lookup, ...NOT_DELETED },
    { email: 1, emailVerifiedAt: 1 },
  ).lean();
  if (!user?.email || !user.emailVerifiedAt) return null;

  const token = generateToken();
  await EmailToken.create({
    userId: user._id,
    purpose: "reset",
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + LIFETIME.resetTokenMs),
  });
  return { userId: user._id.toString(), email: user.email, token };
}

/**
 * Public. AC-14, AC-15. The new password is checked before the link is touched, so a bad password
 * does not use up the link. The link is redeemed once; `sessionVersion` goes up, which signs out
 * every device including any open one. The person signs in again with the new password.
 */
export async function resetPassword(input: {
  token: string;
  newPassword: string;
}): Promise<{ userId: string }> {
  if (!isValidPassword(input.newPassword))
    throw new DataError("INVALID_PASSWORD");

  // Look before hashing, so junk tokens cannot make the server do password hashing work.
  await assertTokenUsable(input.token, RESET_PURPOSES);
  const passwordHash = await hashPassword(input.newPassword);

  const row = await redeemToken(input.token, RESET_PURPOSES);
  const result = await User.updateOne(
    { _id: row.userId },
    { $set: { passwordHash }, $inc: { sessionVersion: 1 } },
  );
  if (result.matchedCount === 0) throw new DataError("TOKEN_INVALID");
  return { userId: row.userId.toString() };
}

/** For the reset page: is this link still usable? Opening the page never uses it up (0003). */
export function checkResetLink(rawToken: string): Promise<void> {
  return assertTokenUsable(rawToken, RESET_PURPOSES);
}

/** For the caller to use when the mail could not be sent: the link must not stay usable (0003 AC-15). */
export async function discardToken(rawToken: string): Promise<void> {
  if (!looksLikeToken(rawToken)) return;
  await connectDb();
  await EmailToken.deleteOne({ tokenHash: hashToken(rawToken) });
}

// ---------------------------------------------------------------------------------------------

async function requireCurrentPassword(
  userId: string,
  passwordHash: string,
  given: unknown,
): Promise<void> {
  const ok =
    typeof given === "string" &&
    isValidPassword(given) &&
    (await verifyPassword(passwordHash, given));
  if (!ok) {
    await recordFailure([passwordKey(userId)]);
    throw new DataError("WRONG_PASSWORD");
  }
}

/** Single use: one conditional delete, so two requests at once cannot both win. */
const RESET_PURPOSES: EmailTokenPurpose[] = ["reset"];

async function redeemToken(
  rawToken: string,
  purposes: EmailTokenPurpose | EmailTokenPurpose[],
) {
  const purpose = { $in: Array.isArray(purposes) ? purposes : [purposes] };
  if (!looksLikeToken(rawToken)) throw new DataError("TOKEN_INVALID");

  await connectDb();
  const tokenHash = hashToken(rawToken);
  const row = await EmailToken.findOneAndDelete({
    tokenHash,
    purpose,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (row) return row;

  // A used link is gone, so used and never valid look the same. An expired one is still there
  // until the cleanup sweep, so it can be told apart for a little while.
  const stale = await EmailToken.exists({ tokenHash, purpose });
  throw new DataError(stale ? "TOKEN_EXPIRED" : "TOKEN_INVALID");
}

/** Checks a link could be redeemed right now, without using it. Throws TOKEN_EXPIRED or TOKEN_INVALID. */
export async function assertTokenUsable(
  rawToken: string,
  purposes: EmailTokenPurpose | EmailTokenPurpose[],
): Promise<void> {
  const purpose = { $in: Array.isArray(purposes) ? purposes : [purposes] };
  if (!looksLikeToken(rawToken)) throw new DataError("TOKEN_INVALID");

  await connectDb();
  const tokenHash = hashToken(rawToken);
  if (
    await EmailToken.exists({
      tokenHash,
      purpose,
      expiresAt: { $gt: new Date() },
    })
  )
    return;
  throw new DataError(
    (await EmailToken.exists({ tokenHash, purpose }))
      ? "TOKEN_EXPIRED"
      : "TOKEN_INVALID",
  );
}
