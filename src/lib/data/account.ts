import "server-only";
import { connectDb } from "@/lib/db";
import { EmailToken, type EmailTokenPurpose } from "@/models/email-token";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { hashPassword, verifyPassword } from "./password";
import {
  LIFETIME,
  THROTTLE,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
  normalizeUsername,
} from "./rules";
import { assertNotThrottled, consumeRate, mailUserKey, passwordKey, recordFailure, resetIpKey } from "./throttle";
import { generateToken, hashToken, looksLikeToken } from "./tokens";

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
  const address = normalizeEmail(typeof input.address === "string" ? input.address : "");
  if (!isValidEmail(address)) throw new DataError("INVALID_EMAIL");

  await assertNotThrottled([passwordKey(viewerId)]);
  await connectDb();
  const user = await User.findById(id, { passwordHash: 1 }).lean();
  if (!user) throw new DataError("NOT_FOUND");
  await requireCurrentPassword(viewerId, user.passwordHash, input.currentPassword);

  await consumeRate(mailUserKey(viewerId), THROTTLE.verifyMailsMax);

  // The message never says whose address this is. The unique index is the final guard at redeem.
  if (await User.exists({ email: address, _id: { $ne: id } })) throw new DataError("EMAIL_TAKEN");

  await EmailToken.deleteMany({ userId: id, purpose: "verify" });
  const token = generateToken();
  await EmailToken.create({
    userId: id,
    purpose: "verify",
    tokenHash: hashToken(token),
    email: address,
    expiresAt: new Date(Date.now() + LIFETIME.verifyTokenMs),
  });
  return { token, address };
}

/**
 * Public. AC-15. Redeems a verify token (one conditional delete, so it works once) and saves the
 * address with `emailVerifiedAt`, together. Throws TOKEN_EXPIRED, TOKEN_INVALID, or EMAIL_TAKEN
 * when someone else verified the same address first.
 */
export async function verifyEmail(rawToken: string): Promise<{ userId: string }> {
  const row = await redeemToken(rawToken, "verify");
  try {
    const result = await User.updateOne(
      { _id: row.userId },
      { $set: { email: row.email, emailVerifiedAt: new Date() } },
    );
    if (result.matchedCount === 0) throw new DataError("TOKEN_INVALID");
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) throw new DataError("EMAIL_TAKEN");
    throw error;
  }
  return { userId: row.userId.toString() };
}

export type ResetRequest = { userId: string; email: string; token: string };

/**
 * Public, throttled (5 per 15 minutes per IP address). AC-15. Takes a username or an email. Returns
 * the mail to send, or null when there is nothing to send: no such person, or no verified email.
 * The caller shows the same reply either way, so the form does not reveal who has an account.
 */
export async function requestReset(input: { identifier: string; ip: string }): Promise<ResetRequest | null> {
  await consumeRate(resetIpKey(input.ip), THROTTLE.resetRequestsMax);

  const raw = typeof input.identifier === "string" ? input.identifier : "";
  const byEmail = raw.includes("@");
  const value = byEmail ? normalizeEmail(raw) : normalizeUsername(raw);
  if (byEmail ? !isValidEmail(value) : value.length === 0) return null;
  const lookup = byEmail ? { email: value } : { username: value };

  await connectDb();
  const user = await User.findOne(lookup, { email: 1, emailVerifiedAt: 1 }).lean();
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
export async function resetPassword(input: { token: string; newPassword: string }): Promise<{ userId: string }> {
  if (!isValidPassword(input.newPassword)) throw new DataError("INVALID_PASSWORD");

  // Look before hashing, so junk tokens cannot make the server do password hashing work.
  await assertTokenUsable(input.token, RESET_PURPOSES);
  const passwordHash = await hashPassword(input.newPassword);

  const row = await redeemToken(input.token, RESET_PURPOSES);
  // A friend link leaves a notice for the owner (0003 AC-11); an email link does not, and clears an old one.
  const set: Record<string, unknown> = { passwordHash };
  const update =
    row.purpose === "friend_reset" && row.issuedById
      ? { $set: { ...set, passwordReset: { byId: row.issuedById, at: new Date() } }, $inc: { sessionVersion: 1 } }
      : { $set: set, $unset: { passwordReset: 1 }, $inc: { sessionVersion: 1 } };
  const result = await User.updateOne({ _id: row.userId }, update);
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

async function requireCurrentPassword(userId: string, passwordHash: string, given: unknown): Promise<void> {
  const ok = typeof given === "string" && isValidPassword(given) && (await verifyPassword(passwordHash, given));
  if (!ok) {
    await recordFailure([passwordKey(userId)]);
    throw new DataError("WRONG_PASSWORD");
  }
}

/** Single use: one conditional delete, so two requests at once cannot both win. */
const RESET_PURPOSES: EmailTokenPurpose[] = ["reset", "friend_reset"];

async function redeemToken(rawToken: string, purposes: EmailTokenPurpose | EmailTokenPurpose[]) {
  const purpose = { $in: Array.isArray(purposes) ? purposes : [purposes] };
  if (!looksLikeToken(rawToken)) throw new DataError("TOKEN_INVALID");

  await connectDb();
  const tokenHash = hashToken(rawToken);
  const row = await EmailToken.findOneAndDelete({ tokenHash, purpose, expiresAt: { $gt: new Date() } }).lean();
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
  if (await EmailToken.exists({ tokenHash, purpose, expiresAt: { $gt: new Date() } })) return;
  throw new DataError((await EmailToken.exists({ tokenHash, purpose })) ? "TOKEN_EXPIRED" : "TOKEN_INVALID");
}
