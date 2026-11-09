import "server-only";
import { Types } from "mongoose";
import { objectSize } from "@/lib/storage";
import { Keepsake, type KeepsakeDoc } from "@/models/keepsake";
import { DataError, type DataErrorCode } from "./errors";
import { LIMITS, thumbKeyFor } from "./rules";

// Helpers shared by Moments and Echoes for the photos attached to them.

export type KeepsakeView = {
  id: string;
  key: string;
  thumbKey: string;
  width: number;
  height: number;
  bytes: number;
  caption?: string;
};

export type KeepsakeInput = {
  key: string;
  thumbKey: string;
  width: number;
  height: number;
  bytes: number;
  caption?: string;
};

export function optionalText(value: unknown, max: number, field: string, code: DataErrorCode): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new DataError(code, `${field} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new DataError(code, `${field} is too long.`);
  return trimmed === "" ? undefined : trimmed;
}

/**
 * AC-17: every key must pass `isKey` (it sits under the id of the Moment or Echo it is saved to),
 * its thumbnail must be its twin, and no key may repeat within one save.
 */
export function validateKeepsakes(input: unknown, max: number, isKey: (key: string) => boolean): KeepsakeInput[] {
  if (!Array.isArray(input) || input.length > max) {
    throw new DataError("INVALID_KEEPSAKE", `At most ${max} photos are allowed here.`);
  }

  const seen = new Set<string>();
  return (input as KeepsakeInput[]).map((k) => {
    const caption = optionalText(k?.caption, LIMITS.captionMax, "caption", "INVALID_KEEPSAKE");
    const sizeOk = (n: unknown, top: number) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= top;

    if (
      typeof k?.key !== "string" ||
      !isKey(k.key) ||
      k.thumbKey !== thumbKeyFor(k.key) ||
      !sizeOk(k.width, LIMITS.keepsakeSideMax) ||
      !sizeOk(k.height, LIMITS.keepsakeSideMax) ||
      !sizeOk(k.bytes, LIMITS.keepsakeBytesMax)
    ) {
      throw new DataError("INVALID_KEEPSAKE", "A photo's key or size is not valid here.");
    }
    if (seen.has(k.key)) throw new DataError("INVALID_KEEPSAKE", "The same photo was sent twice.");
    seen.add(k.key);

    return { key: k.key, thumbKey: k.thumbKey, width: k.width, height: k.height, bytes: k.bytes, caption };
  });
}

/** Spec 0001: saving calls HeadObject on each key to check it exists at the declared size. */
export async function assertObjectsMatch(keepsakes: KeepsakeInput[]): Promise<void> {
  await Promise.all(
    keepsakes.map(async (k) => {
      const [bytes, thumbBytes] = await Promise.all([objectSize(k.key), objectSize(k.thumbKey)]);
      if (bytes === null || thumbBytes === null) throw new DataError("MISSING_OBJECT", "A photo has not finished uploading.");
      if (bytes !== k.bytes) throw new DataError("INVALID_KEEPSAKE", "A photo's size does not match what was uploaded.");
    }),
  );
}

/**
 * Inserts Keepsakes with ids created here in the order sent, so reading by _id keeps that order.
 * Returns the ids so a caller can undo exactly these rows. A repeated key (AC-17) becomes INVALID_KEEPSAKE
 * after the rows this call wrote are removed.
 */
export async function insertKeepsakes(args: {
  momentId: Types.ObjectId;
  echoId: Types.ObjectId | null;
  uploaderId: Types.ObjectId;
  keepsakes: KeepsakeInput[];
  createdAt: Date;
}): Promise<Types.ObjectId[]> {
  const ids = args.keepsakes.map(() => new Types.ObjectId());
  if (ids.length === 0) return ids;
  try {
    await Keepsake.insertMany(
      args.keepsakes.map((k, i) => ({
        _id: ids[i],
        momentId: args.momentId,
        echoId: args.echoId,
        uploaderId: args.uploaderId,
        ...k,
        createdAt: args.createdAt,
      })),
      { ordered: true },
    );
  } catch (error) {
    await Keepsake.deleteMany({ _id: { $in: ids } });
    if ((error as { code?: number })?.code === 11000) throw new DataError("INVALID_KEEPSAKE", "A photo was already saved.");
    throw error;
  }
  return ids;
}

export function toKeepsakeView(k: KeepsakeDoc & { _id: Types.ObjectId }): KeepsakeView {
  return {
    id: k._id.toString(),
    key: k.key,
    thumbKey: k.thumbKey,
    width: k.width,
    height: k.height,
    bytes: k.bytes,
    caption: k.caption ?? undefined,
  };
}
