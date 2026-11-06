import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const friendshipSchema = new Schema(
  {
    // Exactly two ids, sorted ascending, so the pair has one canonical shape.
    userIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      validate: (ids: unknown[]) => ids.length === 2,
    },
    // The two ids joined with ":". Unique, so a pair can never have two rows (AC-5).
    pairKey: { type: String, required: true },
    requesterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["pending", "accepted"], required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    respondedAt: { type: Date },
  },
  { versionKey: false },
);

friendshipSchema.index({ pairKey: 1 }, { unique: true });
// My accepted friends and my pending requests (AC-16).
friendshipSchema.index({ userIds: 1, status: 1 });

export type FriendshipDoc = InferSchemaType<typeof friendshipSchema>;
export const Friendship: Model<FriendshipDoc> =
  (models.Friendship as Model<FriendshipDoc>) ?? model<FriendshipDoc>("Friendship", friendshipSchema);
