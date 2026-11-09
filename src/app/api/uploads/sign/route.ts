import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDataError } from "@/lib/data/errors";
import { LIMITS, THROTTLE, thumbKeyFor } from "@/lib/data/rules";
import { consumeRate, uploadKey } from "@/lib/data/throttle";
import { signedUploadUrl } from "@/lib/storage";
import { checkReservation } from "@/lib/reservation";
import { getCurrentUser } from "@/lib/session";

// Spec 0006 AC-10: hands out a link that lets the browser send one photo straight to private storage.
// It answers a signed out person with 401 JSON and never redirects: the caller is a script, not a page.
// No token, link or key is ever logged.

const THUMB_BYTES_MAX = 512 * 1024;

const bodySchema = z.object({
  momentId: z.string().max(40),
  token: z.string().max(512),
  size: z.number().int().min(1).max(LIMITS.keepsakeBytesMax),
  thumbSize: z.number().int().min(1).max(THUMB_BYTES_MAX),
});

const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const viewer = await getCurrentUser();
  if (!viewer) return reply(401, { error: "signed_out" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply(422, { error: "bad_request" });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return reply(422, { error: "bad_request" });
  const { momentId, token, size, thumbSize } = parsed.data;

  // The token must be genuine, for this person and this Moment id, and under 6 hours old.
  const check = checkReservation(token, viewer.id, momentId);
  if (!check.valid || check.expired) return reply(403, { error: "bad_token" });

  try {
    await consumeRate(uploadKey(viewer.id), THROTTLE.uploadSignsMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return reply(429, { error: "too_many" });
    throw error;
  }

  // The names are made here, never taken from the browser (spec 0001, spec 0002).
  const key = `moments/${momentId}/${randomUUID()}.jpg`;
  const thumbKey = thumbKeyFor(key);
  const [putUrl, thumbPutUrl] = await Promise.all([signedUploadUrl(key, size), signedUploadUrl(thumbKey, thumbSize)]);
  return reply(200, { key, thumbKey, putUrl, thumbPutUrl });
}
