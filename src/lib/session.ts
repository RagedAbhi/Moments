import "server-only";
import { getIronSession } from "iron-session";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { findSessionUser, touchLastSeen } from "@/lib/data/auth-flows";
import { isFreshSession, sessionOptions, type SessionData } from "@/lib/session-config";

// Server Actions are the only place a cookie can be set while handling a request (spec 0003).

async function openSession() {
  const store = await cookies();
  // Unsealing checks the clock (Date.now). Wait for a real request first so it is never read while prerendering.
  await io();
  return getIronSession<SessionData>(store, sessionOptions());
}

/** Sign this device in: seal the id and the user's current session version. */
export async function createSession(userId: string, sessionVersion: number): Promise<void> {
  const session = await openSession();
  session.userId = userId;
  session.sv = sessionVersion;
  session.iat = Date.now();
  await session.save();
}

export async function destroySession(): Promise<void> {
  const session = await openSession();
  session.destroy();
}

export type CurrentUser = { id: string; username: string; displayName: string; sessionVersion: number };

/**
 * The data access layer (Next.js authentication guide). Reads the cookie, then does one indexed
 * lookup and compares the versions. Returns null when nobody valid is signed in.
 * Not wrapped in `use cache: private`: a stale answer would delay "sign out other devices".
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await openSession();
  if (!isFreshSession(session)) return null;
  const user = await findSessionUser(session.userId);
  if (!user || user.sessionVersion !== session.sv) return null;
  // Every visit (a page, an action, an upload) counts as "last seen". At most one write a minute.
  await touchLastSeen(user.id);
  return user;
});

/**
 * For every Server Component, Server Action and route handler that needs a person.
 * Sends a stranger (or a stale cookie) to sign in. The `expired` flag stops the proxy from
 * bouncing a stale cookie straight back to the Hearth.
 */
export async function verifySession(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?expired=1");
  return user;
}
