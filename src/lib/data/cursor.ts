import type { Types } from "mongoose";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";

export type Cursor = { createdAt: Date; id: Types.ObjectId };

/** AC-8: an opaque base64url of the last row's `{createdAt, _id}`. */
export function encodeCursor(createdAt: Date, id: Types.ObjectId): string {
  return Buffer.from(`${createdAt.getTime()}:${id.toString()}`).toString("base64url");
}

export function decodeCursor(cursor: string): Cursor {
  const [time, rawId, ...rest] = Buffer.from(cursor, "base64url").toString().split(":");
  const id = parseObjectId(rawId);
  const ms = Number(time);
  if (rest.length > 0 || !id || !/^\d+$/.test(time ?? "") || !Number.isSafeInteger(ms)) {
    throw new DataError("INVALID_CURSOR");
  }
  return { createdAt: new Date(ms), id };
}
