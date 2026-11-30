import "server-only";
import { connectDb } from "@/lib/db";
import { EmailToken } from "@/models/email-token";
import { SignupAttempt } from "@/models/signup-attempt";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { THROTTLE } from "./rules";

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
  const count = await SignupAttempt.countDocuments({
    ip,
    at: { $gte: since },
    _id: { $lte: row._id },
  });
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

export type EmailStatus = {
  email: string | null;
  verified: boolean;
  pendingAddress: string | null;
};

/** Settings: the saved address, and a change waiting for its link to be opened. */
export async function getEmailStatus(viewerId: string): Promise<EmailStatus> {
  const id = parseObjectId(viewerId);
  if (!id) return { email: null, verified: false, pendingAddress: null };
  await connectDb();
  const [user, pending] = await Promise.all([
    // deleted:ok the signed in person's own account (a deleted account has no session)
    User.findById(id, { email: 1, emailVerifiedAt: 1 }).lean(),
    EmailToken.findOne(
      { userId: id, purpose: "verify", expiresAt: { $gt: new Date() } },
      { email: 1 },
    ).lean(),
  ]);
  return {
    email: user?.email ?? null,
    verified: Boolean(user?.email && user.emailVerifiedAt),
    pendingAddress: pending?.email ?? null,
  };
}

/** Bump the version so every device but the one that asks (it gets a new cookie) is signed out (AC-14). */
export async function bumpSessionVersion(
  viewerId: string,
): Promise<{ sessionVersion: number }> {
  const id = parseObjectId(viewerId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const user = await User.findByIdAndUpdate(
    id,
    { $inc: { sessionVersion: 1 } },
    { returnDocument: "after", projection: { sessionVersion: 1 } },
  );
  if (!user) throw new DataError("NOT_FOUND");
  return { sessionVersion: user.sessionVersion };
}

/** For the session check: one indexed lookup by id (0003 verifySession). */
/** A visit moves `lastSeenAt` forward only when it is older than this, so a burst of requests is one write. */
export const LAST_SEEN_EVERY_MS = 60 * 1000;

/** Marks a visit. Best effort: a problem here never stops a page. */
export async function touchLastSeen(
  userId: string,
  now = new Date(),
): Promise<void> {
  const id = parseObjectId(userId);
  if (!id) return;
  try {
    await connectDb();
    await User.updateOne(
      {
        _id: id,
        $or: [
          { lastSeenAt: { $exists: false } },
          { lastSeenAt: { $lt: new Date(now.getTime() - LAST_SEEN_EVERY_MS) } },
        ],
      },
      { $set: { lastSeenAt: now } },
    );
  } catch {
    console.error("[session] could not update last seen");
  }
}

export async function findSessionUser(
  userId: string,
): Promise<{
  id: string;
  displayName: string;
  username: string;
  sessionVersion: number;
} | null> {
  const id = parseObjectId(userId);
  if (!id) return null;
  await connectDb();
  // deleted:ok the check itself: a deleted account never passes (spec 0021 AC-7)
  const user = await User.findById(id, {
    displayName: 1,
    username: 1,
    sessionVersion: 1,
    pendingUntil: 1,
    deletedAt: 1,
  }).lean();
  // Spec 0017: a pending account never has a session, even if a cookie were somehow made.
  // Spec 0021 AC-7: a deleted account never passes, whatever its session version.
  return user && !user.pendingUntil && !user.deletedAt
    ? {
        id: user._id.toString(),
        displayName: user.displayName,
        username: user.username,
        sessionVersion: user.sessionVersion,
      }
    : null;
}
