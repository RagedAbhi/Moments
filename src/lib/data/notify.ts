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

/**
 * Spec 0011 AC-8. One "liked" notification per liker per Moment: a repeat like, or an unlike and a
 * like again, changes nothing. Never throws, like `notify`. A duplicate key from two likes at the
 * same moment means the row is already there.
 */
export async function notifyLike(authorId: Types.ObjectId, likerId: Types.ObjectId, momentId: Types.ObjectId): Promise<void> {
  if (authorId.equals(likerId)) return;
  try {
    await connectDb();
    await Notification.updateOne(
      { recipientId: authorId, actorId: likerId, momentId, type: "liked_moment" },
      { $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return;
    console.error("notification write failed", error instanceof Error ? error.name : "unknown");
  }
}

/** Like `notifyLike`, for an Echo: once per liker per Echo, never to yourself, never throws. */
export async function notifyEchoLike(
  authorId: Types.ObjectId,
  likerId: Types.ObjectId,
  momentId: Types.ObjectId,
  echoId: Types.ObjectId,
): Promise<void> {
  if (authorId.equals(likerId)) return;
  try {
    await connectDb();
    await Notification.updateOne(
      { recipientId: authorId, actorId: likerId, echoId, type: "liked_echo" },
      { $setOnInsert: { momentId, createdAt: new Date() } },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return;
    console.error("notification write failed", error instanceof Error ? error.name : "unknown");
  }
}

/**
 * Spec 0011 AC-15. A friend request that has been dealt with (accepted, declined, cancelled or the
 * friendship ended) stops counting as unread. Never throws: the friendship change already happened.
 */
export async function markFriendRequestsRead(recipientId: Types.ObjectId, actorId: Types.ObjectId): Promise<void> {
  try {
    await connectDb();
    await Notification.updateMany(
      { recipientId, actorId, type: "friend_request", readAt: null },
      { $set: { readAt: new Date() } },
    );
  } catch (error) {
    console.error("notification update failed", error instanceof Error ? error.name : "unknown");
  }
}
