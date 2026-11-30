import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIFETIME } from "@/lib/data/rules";

export const NOTIFICATION_TYPES = [
  "friend_request",
  "friend_accepted",
  "tagged_companion",
  "mentioned_echo",
  "new_echo",
  "liked_moment",
  "liked_echo",
  "invite_accepted",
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
// One like notification per liker per Moment, even when two likes arrive together (spec 0011 AC-8).
notificationSchema.index(
  { recipientId: 1, actorId: 1, momentId: 1 },
  { unique: true, partialFilterExpression: { type: "liked_moment" } },
);

// One like notification per liker per Echo.
notificationSchema.index(
  { recipientId: 1, actorId: 1, echoId: 1 },
  { unique: true, partialFilterExpression: { type: "liked_echo" } },
);

export type NotificationDoc = InferSchemaType<typeof notificationSchema>;
export const Notification: Model<NotificationDoc> =
  (models.Notification as Model<NotificationDoc>) ?? model<NotificationDoc>("Notification", notificationSchema);
