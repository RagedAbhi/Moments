import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Notification, type NotificationType } from "@/models/notification";

export type NewNotification = {
  recipientId: Types.ObjectId;
  type: NotificationType;
  actorId: Types.ObjectId;
  momentId?: Types.ObjectId;
  echoId?: Types.ObjectId;
  friendshipId?: Types.ObjectId;
};

/**
 * AC-12. Writes the notifications for one event. Never throws: the Moment, Echo or friendship
 * the event is about is already saved, and failing the caller here would make the person retry
 * something that worked. Nobody is notified about their own action.
 */
export async function notify(rows: NewNotification[], createdAt: Date = new Date()): Promise<void> {
  const list = rows.filter((row) => !row.recipientId.equals(row.actorId));
  if (list.length === 0) return;

  try {
    await connectDb();
    await Notification.insertMany(list.map((row) => ({ ...row, createdAt })));
  } catch (error) {
    // Type only. Never log ids or content.
    console.error("notification write failed", error instanceof Error ? error.name : "unknown");
  }
}
