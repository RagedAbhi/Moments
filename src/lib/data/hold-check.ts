import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { LegalHold } from "@/models/legal-hold";

// Spec 0025 AC-5. "Is this held?" in one place. It reads only active `LegalHold` rows, so no stale flag on another
// collection can hide a hold. Feature 35 (the purge job) must call `isHeld` or `heldTargets` for every candidate and
// again just before each erase. This file imports no other data module, so retention.ts and account-deletion.ts can use it.

type Id = Types.ObjectId | string;

/** An archive row (`DeletedItem`), or a `User` row of a deleted account. */
export type HeldInput =
  | {
      kind: "moment" | "echo" | "friendship";
      sourceId: Id;
      batchId?: Id | null;
      /** An Echo's Moment: an Echo deleted on its own stays protected with its Moment. */
      momentId?: Id | null;
    }
  | { kind: "user"; id: Id };

const asObjectId = (value: Id): Types.ObjectId | null => {
  if (value instanceof Types.ObjectId) return value;
  return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;
};

/** For many inputs at once. The answer is in the same order as the input. */
export async function heldTargets(inputs: HeldInput[]): Promise<boolean[]> {
  if (inputs.length === 0) return [];
  await connectDb();

  const itemIds = new Map<string, Types.ObjectId>();
  const batchIds = new Map<string, Types.ObjectId>();
  const userIds = new Map<string, Types.ObjectId>();
  const keep = (map: Map<string, Types.ObjectId>, value: Id | null | undefined) => {
    const id = value ? asObjectId(value) : null;
    if (id) map.set(id.toString(), id);
  };
  for (const input of inputs) {
    if (input.kind === "user") keep(userIds, input.id);
    else {
      if (input.kind !== "friendship") keep(itemIds, input.sourceId);
      keep(itemIds, input.momentId);
      keep(batchIds, input.batchId);
    }
  }

  const or: Record<string, unknown>[] = [];
  if (itemIds.size > 0) or.push({ targetKind: { $in: ["moment", "echo"] }, targetId: { $in: [...itemIds.values()] } });
  if (batchIds.size > 0) or.push({ targetKind: "account", batchId: { $in: [...batchIds.values()] } });
  if (userIds.size > 0) or.push({ targetKind: "account", targetId: { $in: [...userIds.values()] } });
  if (or.length === 0) return inputs.map(() => false);

  const holds = await LegalHold.find({ active: true, $or: or }, { targetKind: 1, targetId: 1, batchId: 1 }).lean();
  const items = new Set<string>(); // "kind:id"
  const batches = new Set<string>();
  const users = new Set<string>();
  for (const hold of holds) {
    if (hold.targetKind === "account") {
      users.add(hold.targetId.toString());
      if (hold.batchId) batches.add(hold.batchId.toString());
    } else items.add(`${hold.targetKind}:${hold.targetId}`);
  }

  return inputs.map((input) => {
    if (input.kind === "user") return users.has(input.id.toString());
    if (input.batchId && batches.has(input.batchId.toString())) return true;
    if (input.kind === "friendship") return false;
    if (items.has(`${input.kind}:${input.sourceId}`)) return true;
    // An Echo is held when its Moment is.
    return input.kind === "echo" && Boolean(input.momentId) && items.has(`moment:${input.momentId}`);
  });
}

/** For one item. */
export async function isHeld(input: HeldInput): Promise<boolean> {
  return (await heldTargets([input]))[0] ?? false;
}
