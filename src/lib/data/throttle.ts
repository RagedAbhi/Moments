import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { DailyAttempt } from "@/models/daily-attempt";
import { LoginAttempt } from "@/models/login-attempt";
import { DataError } from "./errors";
import { THROTTLE } from "./rules";

/**
 * AC-13: refuse when any of the keys already has 5 failures in the last 15 minutes.
 * The `at` filter matters because the TTL index only sweeps about once a minute.
 */
export async function assertNotThrottled(keys: string[]): Promise<void> {
  await connectDb();
  const since = new Date(Date.now() - THROTTLE.windowMs);

  const counts = await Promise.all(
    keys.map((key) =>
      LoginAttempt.countDocuments({ key, at: { $gte: since } }),
    ),
  );
  if (counts.some((count) => count >= THROTTLE.maxFailures)) {
    throw new DataError("THROTTLED");
  }
}

/** Written only on a failure. A success does not clear rows. */
export async function recordFailure(keys: string[]): Promise<void> {
  await connectDb();
  const at = new Date();
  await LoginAttempt.insertMany(keys.map((key) => ({ key, at })));
}

/**
 * For limits that count every request, not only failures (each request costs a mail).
 * The row is written first, then counted, so parallel requests cannot all slip past the limit.
 * A refused request takes its own row back so it does not extend the wait.
 */
export async function consumeRate(
  key: string,
  max: number,
): Promise<Types.ObjectId> {
  await connectDb();
  const row = await LoginAttempt.create({ key, at: new Date() });
  const since = new Date(Date.now() - THROTTLE.windowMs);
  const count = await LoginAttempt.countDocuments({ key, at: { $gte: since } });
  if (count > max) {
    await LoginAttempt.deleteOne({ _id: row._id });
    throw new DataError("THROTTLED");
  }
  return row._id;
}

/**
 * Spec 0022 AC-3. One admin password try: a row on every key is written first, then each key is counted, so parallel
 * guesses cannot pass a count of `max`. Over the cap on any key: this try's rows are taken back and it throws
 * THROTTLED, before the password is looked at. Returns the row ids; the caller removes them after a correct password.
 */
export async function reserveTries(
  entries: { key: string; max: number }[],
): Promise<Types.ObjectId[]> {
  await connectDb();
  const at = new Date();
  const rows = await LoginAttempt.insertMany(
    entries.map(({ key }) => ({ key, at })),
  );
  const ids = rows.map((row) => row._id);
  const since = new Date(Date.now() - THROTTLE.windowMs);
  const counts = await Promise.all(
    entries.map(({ key }) =>
      LoginAttempt.countDocuments({ key, at: { $gte: since } }),
    ),
  );
  if (counts.some((count, i) => count > entries[i].max)) {
    await LoginAttempt.deleteMany({ _id: { $in: ids } });
    throw new DataError("THROTTLED");
  }
  return ids;
}

export async function releaseRows(ids: Types.ObjectId[]): Promise<void> {
  if (ids.length === 0) return;
  await connectDb();
  await LoginAttempt.deleteMany({ _id: { $in: ids } });
}

/**
 * For limits counted over a whole day (spec 0020 AC-11). `LoginAttempt` rows are swept after 15 minutes, so a
 * day long window has its own collection. Same shape as `consumeRate`: write, count, take the row back if over.
 */
export async function consumeDailyRate(
  key: string,
  max: number,
): Promise<void> {
  await connectDb();
  const row = await DailyAttempt.create({ key, at: new Date() });
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const count = await DailyAttempt.countDocuments({ key, at: { $gte: since } });
  if (count > max) {
    await DailyAttempt.deleteOne({ _id: row._id });
    throw new DataError("THROTTLED");
  }
}

/** Spec 0022 AC-4. Wrong codes counted over a day, per admin. */
export async function dailyCount(key: string): Promise<number> {
  await connectDb();
  return DailyAttempt.countDocuments({
    key,
    at: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  });
}
export async function addDaily(key: string): Promise<void> {
  await connectDb();
  await DailyAttempt.create({ key, at: new Date() });
}

export const ipKey = (ip: string) => `ip:${ip}`;
/** Wrong "current password" guesses from a signed in session (change password, add email). */
export const passwordKey = (userId: string) => `pw:${userId}`;
export const mailUserKey = (userId: string) => `mail:user:${userId}`;
export const resetIpKey = (ip: string) => `reset:ip:${ip}`;
// Capped so a flood of junk usernames cannot create unbounded distinct keys.
export const userKey = (normalizedUsername: string) =>
  `user:${normalizedUsername.slice(0, 64)}`;
export const lookupKey = (userId: string) => `lookup:${userId}`;
export const displayNameKey = (userId: string) => `name:${userId}`;
export const searchKey = (userId: string) => `search:${userId}`;
export const requestKey = (userId: string) => `friendreq:${userId}`;
export const resendIpKey = (ip: string) => `resend:ip:${ip}`;
export const uploadKey = (userId: string) => `upload:${userId}`;
export const likeKey = (userId: string) => `like:${userId}`;
/** Invite emails and address checks per person per day (spec 0020 AC-11). */
export const inviteMailKey = (userId: string) => `invitemail:${userId}`;
export const echoKey = (userId: string) => `echo:${userId}`;

/** Admin sign in keys (spec 0022). The username goes in as a hash, never as typed text. */
export const adminUserKey = (usernameHash: string) =>
  `admin:user:${usernameHash}`;
export const adminIpKey = (ip: string) => `admin:ip:${ip.slice(0, 64)}`;
export const adminDeviceKey = (deviceId: string) => `admin:dev:${deviceId}`;
export const adminCodeKey = (adminId: string) => `admin:code:${adminId}`;
export const adminCodeWrongKey = (adminId: string) =>
  `admin:codewrong:${adminId}`;
