import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIFETIME } from "@/lib/data/rules";

export const NOTIFICATION_TYPES = [
  "friend_request",
  "friend_accepted",
  "tagged_companion",
  "mentioned_echo",
  "new_echo",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const notificationSchema = new Schema(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Echo notifications carry both ids, so deleting the Moment removes them all (AC-10).
    momentId: { type: Schema.Types.ObjectId, ref: "Moment" },
    echoId: { type: Schema.Types.ObjectId, ref: "Echo" },
    friendshipId: { type: Schema.Types.ObjectId, ref: "Friendship" },
    readAt: { type: Date },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

// The inbox, newest first with a stable cursor (AC-12, AC-16). Also serves the unread count.
notificationSchema.index({ recipientId: 1, createdAt: -1, _id: -1 });
// Notifications delete themselves after 90 days (AC-12).
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: LIFETIME.notificationSeconds });
// The delete cascades find rows by the Moment or Echo they point at (AC-10).
notificationSchema.index({ momentId: 1 }, { sparse: true });
notificationSchema.index({ echoId: 1 }, { sparse: true });

export type NotificationDoc = InferSchemaType<typeof notificationSchema>;
export const Notification: Model<NotificationDoc> =
  (models.Notification as Model<NotificationDoc>) ?? model<NotificationDoc>("Notification", notificationSchema);
