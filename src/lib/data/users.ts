import "server-only";
import { connectDb } from "@/lib/db";
import { Friendship } from "@/models/friendship";
import { User } from "@/models/user";
import { isEmailConfirmedElsewhere } from "./account";
import { recordAuditBestEffort } from "./audit";
import { DataError } from "./errors";
import { isHeld } from "./hold-check";
import { parseObjectId } from "./ids";
import { finishAccountDeletion } from "./account-deletion";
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
import {
  isReservedUsername,
  isValidFullName,
  usernameBaseFromName,
  usernameCandidate,
} from "./username";
import { assertNotThrottled, ipKey, recordFailure, userKey } from "./throttle";

export type CreateUserInput = {
  /** Left out at sign up: the username is then made from `fullName` (or the display name) and made unique. */
  username?: string;
  fullName?: string;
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
  username: string;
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
  const chosen = input.username === undefined ? undefined : normalizeUsername(input.username);
  if (chosen !== undefined && !isValidUsername(chosen)) throw new DataError("INVALID_USERNAME");
  if (input.fullName !== undefined && !isValidFullName(input.fullName))
    throw new DataError("INVALID_FULL_NAME");
  if (!isValidDisplayName(input.displayName))
    throw new DataError("INVALID_DISPLAY_NAME");
  if (!isValidPassword(input.password)) throw new DataError("INVALID_PASSWORD");

  let email: string | undefined;
  if (input.email !== undefined) {
    email = normalizeEmail(input.email);
    if (!isValidEmail(email)) throw new DataError("INVALID_EMAIL");
  }

  await connectDb();
  // Spec 0017 AC-3: only a CONFIRMED address on another account blocks this one.
  if (email && (await isEmailConfirmedElsewhere(email)))
    throw new DataError("EMAIL_TAKEN");

  // Hash first: it is the slow step, and the invite should be held for as short a time as possible.
  const passwordHash = await hashPassword(input.password);
  const invite =
    input.inviteToken === undefined
      ? null
      : await redeemInvite(input.inviteToken);

  // Spec 0017: an account with an email is pending until it is confirmed. It owns nothing, so an invite's
  // friendship waits for the confirmation (`pendingInviterId`, used by `verifyEmail`).
  const pending = email !== undefined;
  const base = usernameBaseFromName(input.fullName ?? "", input.displayName);
  // A chosen username is tried once. A generated one (AC-3) gets a number added when it is taken, and is never a
  // reserved name as is. Deleted accounts keep their username until purged, so the unique index covers them.
  const attempts = chosen === undefined ? 12 : 1;
  let user;
  let username = chosen ?? base;
  try {
    for (let attempt = 0; ; attempt++) {
      username = chosen ?? usernameCandidate(base, attempt);
      if (chosen === undefined && isReservedUsername(username)) {
        if (attempt + 1 < attempts) continue;
        throw new DataError("USERNAME_UNAVAILABLE");
      }
      try {
        user = await User.create({
          username,
          ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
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
        break;
      } catch (error) {
        if (isDuplicateKey(error) && attempt + 1 < attempts) continue;
        throw error;
      }
    }
  } catch (error) {
    if (invite) await releaseInvite(invite.id);
    if (isDuplicateKey(error)) {
      throw new DataError(chosen === undefined ? "USERNAME_UNAVAILABLE" : "USERNAME_TAKEN");
    }
    throw error;
  }

  if (invite) {
    try {
      if (!pending) {
        // The newcomer is brand new, so no friendship row can exist for this pair yet.
        const { userIds, pairKey } = friendshipPair(
          invite.inviterId.toString(),
          user._id.toString(),
        );
        const now = new Date();
        await Friendship.create({
          userIds,
          pairKey,
          requesterId: invite.inviterId,
          status: "accepted",
          createdAt: now,
          respondedAt: now,
        });
      }
      await markInviteUsedBy(invite.id, user._id);
    } catch (error) {
      // No half made account: take it back and give the invite back.
      await User.deleteOne({ _id: user._id });
      await releaseInvite(invite.id);
      throw error;
    }
  }

  return {
    id: user._id.toString(),
    username,
    sessionVersion: user.sessionVersion,
    pending,
    ...(email ? { email } : {}),
  };
}

export type VerifiedLogin = {
  pending?: false;
  deletedRestorable?: false;
  id: string;
  sessionVersion: number;
};
/**
 * Spec 0021 AC-7: the right password for an account deleted less than 14 days ago. No session is made. The caller
 * sends the person to the Restore my account page. Every other caller must treat this as a refusal.
 */
export type DeletedRestorableLogin = {
  deletedRestorable: true;
  pending?: false;
  id: string;
};
/** Spec 0017 AC-4: the right password, but the email is not confirmed yet. No session is made for this. */
export type PendingLogin = {
  pending: true;
  deletedRestorable?: false;
  id: string;
  username: string;
  maskedEmail: string;
};

/**
 * Public, throttled (AC-13). A wrong username and a wrong password give the same
 * error and take a similar time. Failures are recorded against the IP and the
 * username; refused attempts are not (they never reach the password check).
 * Spec 0017 AC-4: a pending account with the right password gets the `PendingLogin` result, not a
 * session, and it is not counted as a failure.
 */
export async function verifyLogin(input: {
  /** A username, or a confirmed email address (spec 0027 AC-7). One leading @ is ignored. */
  identifier: string;
  password: string;
  ip: string;
  userAgent?: string;
}): Promise<VerifiedLogin | PendingLogin | DeletedRestorableLogin> {
  return checkCredentials(input, { audit: true });
}

/**
 * The shared, throttled password check. `verifyLogin` and `changePendingEmail` both use it so they
 * share one limit and one wrong credentials answer.
 */
export async function checkCredentials(
  input: {
    identifier: string;
    password: string;
    ip: string;
    userAgent?: string;
  },
  options: { audit?: boolean } = {},
): Promise<VerifiedLogin | PendingLogin | DeletedRestorableLogin> {
  // Spec 0027 AC-7: one leading @ is dropped, then valid email text looks up a CONFIRMED address, anything else a username.
  const typed = normalizeUsername(input.identifier).replace(/^@/, "");
  await connectDb();

  // Oversized passwords are refused before hashing so they cannot be used to burn CPU.
  // deleted:ok the sign in check itself decides what a deleted account gets (spec 0021 AC-7)
  let user = null;
  if (isValidPassword(input.password)) {
    if (isValidEmail(typed)) {
      // deleted:ok the sign in check itself decides what a deleted account gets (spec 0021 AC-7)
      user = await User.findOne({ email: typed, emailVerifiedAt: { $type: "date" } });
    } else if (isValidUsername(typed)) {
      // deleted:ok same as above
      user = await User.findOne({ username: typed });
    }
  }

  // One guess budget per account: failures are keyed on the account's username, or on the typed text when nothing matched.
  const keys = [ipKey(input.ip), userKey(user?.username ?? typed)];
  await assertNotThrottled(keys);

  const ok = user
    ? await verifyPassword(user.passwordHash, input.password)
    : await verifyAgainstDummy(input.password);

  // Spec 0023 AC-8. A refused try for a real account is a line (best effort); an unknown name writes nothing.
  const failedLine = (state?: "pending" | "deleted") =>
    options.audit && user
      ? recordAuditBestEffort({
          actor: { kind: "user", id: user._id },
          kind: "user.sign_in_failed",
          target: { kind: "session" },
          subjectIds: [user._id],
          detail: state ? `state=${state}` : undefined,
          ip: input.ip,
          userAgent: (input.userAgent ?? "").slice(0, 200),
        })
      : Promise.resolve();

  if (!user || !ok) {
    await recordFailure(keys);
    await failedLine(user?.deletedAt ? "deleted" : user?.pendingUntil ? "pending" : undefined);
    throw new DataError("INVALID_CREDENTIALS");
  }

  if (user.deletedAt) {
    // Spec 0021 AC-7: within the undo window the right password leads to Restore my account. After it, the same
    // plain refusal as a wrong password, and not a throttle failure (the password was right).
    // Spec 0025 AC-7. A held account is treated like one past its window: no Restore is offered, and nothing says why.
    if (user.undoUntil && user.undoUntil.getTime() > Date.now() && !(await isHeld({ kind: "user", id: user._id }))) {
      await finishAccountDeletion(user._id.toString()); // the batch must be complete before it can be restored
      return { deletedRestorable: true, id: user._id.toString() };
    }
    await failedLine("deleted");
    throw new DataError("INVALID_CREDENTIALS");
  }

  if (user.pendingUntil) {
    return {
      pending: true,
      id: user._id.toString(),
      username: user.username,
      maskedEmail: maskEmail(user.email ?? ""),
    };
  }

  await User.updateOne({ _id: user._id }, { $set: { lastSeenAt: new Date() } });
  return { id: user._id.toString(), sessionVersion: user.sessionVersion };
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * Spec 0018 AC-19. Changes the display name. The name is checked by the same rule as sign up (1 to 40
 * characters after trimming, no control characters). An unknown id is NOT_FOUND. Returns the saved name.
 */
export async function changeDisplayName(
  userId: string,
  displayName: string,
): Promise<string> {
  if (!isValidDisplayName(displayName))
    throw new DataError("INVALID_DISPLAY_NAME");
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const trimmed = displayName.trim();
  const result = await User.updateOne(
    { _id: id },
    { $set: { displayName: trimmed } },
  );
  if (result.matchedCount === 0) throw new DataError("NOT_FOUND");
  return trimmed;
}

/** Spec 0027 AC-9. The person's own full name, for Edit profile. Read from their own row only, never for another person. */
export async function getOwnFullName(userId: string): Promise<string> {
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  // deleted:ok the viewer's own row, read by their own id from a live session
  const row = await User.findById(id, { fullName: 1 }).lean();
  return row?.fullName ?? "";
}

/**
 * Spec 0027 AC-9. Saves the display name and, when given, the full name in one write, so one save counts once toward the
 * limit. A full name that is already set cannot be cleared (INVALID_FULL_NAME). The username never changes.
 */
export async function changeProfileNames(
  userId: string,
  input: { displayName: string; fullName?: string },
): Promise<{ displayName: string; fullName?: string }> {
  if (!isValidDisplayName(input.displayName)) throw new DataError("INVALID_DISPLAY_NAME");
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const set: Record<string, string> = { displayName: input.displayName.trim() };
  let fullName: string | undefined;
  if (input.fullName !== undefined) {
    const typed = input.fullName.trim();
    if (typed === "") {
      // deleted:ok the viewer's own row, by their own id
      const row = await User.findById(id, { fullName: 1 }).lean();
      if (row?.fullName) throw new DataError("INVALID_FULL_NAME"); // once set it cannot be cleared
    } else {
      if (!isValidFullName(typed)) throw new DataError("INVALID_FULL_NAME");
      set.fullName = typed;
      fullName = typed;
    }
  }
  const result = await User.updateOne({ _id: id }, { $set: set });
  if (result.matchedCount === 0) throw new DataError("NOT_FOUND");
  return { displayName: set.displayName, ...(fullName !== undefined ? { fullName } : {}) };
}
