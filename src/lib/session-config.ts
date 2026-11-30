import type { SessionOptions } from "iron-session";

// Shared by the session module and proxy.ts. No `server-only` import here so the proxy can load it.

export type SessionData = {
  userId: string;
  /** The user's `sessionVersion` when this cookie was made. */
  sv: number;
  /** Issue time, ms since epoch. Used to renew the cookie every 7 days. */
  iat: number;
};

export const SESSION_COOKIE = "moments_session";
export const SESSION_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
export const RENEW_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function sessionOptions(): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters. See .env.example.");
  }
  return {
    cookieName: SESSION_COOKIE,
    password,
    ttl: SESSION_MAX_AGE_SECONDS,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      // No maxAge: a browser session cookie, gone when the browser or app is closed. Signing in again is then
      // needed on the next open. (An explicit undefined also makes iron-session stop expiring the sealed value.)
      maxAge: undefined,
    },
  };
}

export function isFreshSession(data: Partial<SessionData>): data is SessionData {
  return typeof data.userId === "string" && typeof data.sv === "number" && typeof data.iat === "number";
}
