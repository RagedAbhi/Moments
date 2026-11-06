import { Types } from "mongoose";

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/**
 * Strict ObjectId parser. `Types.ObjectId.isValid` also accepts any 12 character string,
 * which would let junk through, so only 24 hex characters count here.
 */
export function parseObjectId(input: unknown): Types.ObjectId | null {
  return typeof input === "string" && OBJECT_ID.test(input) ? new Types.ObjectId(input) : null;
}
