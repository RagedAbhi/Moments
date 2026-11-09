import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Spec 0006: a signed note that says "this person opened the New Moment page for this Moment id".
// It stops anyone writing files under an id they were not given. Nothing is stored in the database.

export const RESERVATION_TTL_MS = 6 * 60 * 60 * 1000;

function signingKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters. See .env.example.");
  }
  // A key of its own, so the session secret itself is never used to sign anything else directly.
  return createHmac("sha256", secret).update("moment-reservation").digest();
}

function sign(payload: string): Buffer {
  return createHmac("sha256", signingKey()).update(payload).digest();
}

/** `base64url(userId:momentId:expiresAt)` then `.` then the base64url signature. */
export function makeReservation(userId: string, momentId: string, now: number = Date.now()): string {
  const payload = Buffer.from(`${userId}:${momentId}:${now + RESERVATION_TTL_MS}`).toString("base64url");
  return `${payload}.${sign(payload).toString("base64url")}`;
}

export type ReservationCheck = { valid: boolean; expired: boolean };

/**
 * Is this token genuine, and is it for this person and this Moment id?
 * `valid` ignores the clock (the save action accepts an old form), `expired` says whether the
 * 6 hours are up (the sign route refuses an expired one).
 */
export function checkReservation(
  token: unknown,
  userId: string,
  momentId: string,
  now: number = Date.now(),
): ReservationCheck {
  const no = { valid: false, expired: false };
  if (typeof token !== "string" || token.length > 512) return no;

  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return no;

  const given = Buffer.from(signature, "base64url");
  const wanted = sign(payload);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return no;

  const [tokenUser, tokenMoment, expiresAt] = Buffer.from(payload, "base64url").toString().split(":");
  if (tokenUser !== userId || tokenMoment !== momentId) return no;

  const expiry = Number(expiresAt);
  if (!Number.isFinite(expiry)) return no;
  return { valid: true, expired: now > expiry };
}
