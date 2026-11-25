import "server-only";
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

  const counts = await Promise.all(keys.map((key) => LoginAttempt.countDocuments({ key, at: { $gte: since } })));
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
export async function consumeRate(key: string, max: number): Promise<void> {
  await connectDb();
  const row = await LoginAttempt.create({ key, at: new Date() });
  const since = new Date(Date.now() - THROTTLE.windowMs);
  const count = await LoginAttempt.countDocuments({ key, at: { $gte: since } });
  if (count > max) {
    await LoginAttempt.deleteOne({ _id: row._id });
    throw new DataError("THROTTLED");
  }
}

/**
 * For limits counted over a whole day (spec 0020 AC-11). `LoginAttempt` rows are swept after 15 minutes, so a
 * day long window has its own collection. Same shape as `consumeRate`: write, count, take the row back if over.
 */
export async function consumeDailyRate(key: string, max: number): Promise<void> {
  await connectDb();
  const row = await DailyAttempt.create({ key, at: new Date() });
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const count = await DailyAttempt.countDocuments({ key, at: { $gte: since } });
  if (count > max) {
    await DailyAttempt.deleteOne({ _id: row._id });
    throw new DataError("THROTTLED");
  }
}

export const ipKey = (ip: string) => `ip:${ip}`;
/** Wrong "current password" guesses from a signed in session (change password, add email). */
export const passwordKey = (userId: string) => `pw:${userId}`;
export const mailUserKey = (userId: string) => `mail:user:${userId}`;
export const resetIpKey = (ip: string) => `reset:ip:${ip}`;
// Capped so a flood of junk usernames cannot create unbounded distinct keys.
export const userKey = (normalizedUsername: string) => `user:${normalizedUsername.slice(0, 64)}`;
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
