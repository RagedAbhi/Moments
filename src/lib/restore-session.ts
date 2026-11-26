import "server-only";
import { getIronSession, type SessionOptions } from "iron-session";
import { io } from "next/cache";
import { cookies } from "next/headers";

// Spec 0021 AC-7. A short lived cookie set only after the right username and password of a deleted account. It
// holds the user id and nothing else. The Restore my account page reads it. It is used once: the restore clears it,
// and the database update that restores works only while the account is still deleted.

export const RESTORE_COOKIE = "moments_restore";
export const RESTORE_MAX_AGE_SECONDS = 10 * 60;

type RestoreData = { userId?: string; iat?: number };

function restoreOptions(): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32)
    throw new Error(
      "SESSION_SECRET must be at least 32 characters. See .env.example.",
    );
  return {
    cookieName: RESTORE_COOKIE,
    password,
    ttl: RESTORE_MAX_AGE_SECONDS,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: RESTORE_MAX_AGE_SECONDS,
    },
  };
}

async function open() {
  const store = await cookies();
  await io();
  return getIronSession<RestoreData>(store, restoreOptions());
}

export async function setRestoreCookie(userId: string): Promise<void> {
  const session = await open();
  session.userId = userId;
  session.iat = Date.now();
  await session.save();
}

/** The deleted account's id, or null when there is no cookie or it is older than 10 minutes. */
export async function readRestoreCookie(): Promise<string | null> {
  const session = await open();
  if (typeof session.userId !== "string" || typeof session.iat !== "number")
    return null;
  if (Date.now() - session.iat > RESTORE_MAX_AGE_SECONDS * 1000) return null;
  return session.userId;
}

export async function clearRestoreCookie(): Promise<void> {
  const session = await open();
  session.destroy();
}
