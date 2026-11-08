import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIFETIME } from "@/lib/data/rules";

const inviteSchema = new Schema(
  {
    // The link carries the raw token. Only its SHA 256 hash is stored.
    tokenHash: { type: String, required: true },
    inviterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    usedById: { type: Schema.Types.ObjectId, ref: "User" },
    usedAt: { type: Date },
    cancelledAt: { type: Date },
  },
  { versionKey: false },
);

// Redeem a link (AC-11, AC-16).
inviteSchema.index({ tokenHash: 1 }, { unique: true });
// Count and list one person's open links (spec 0005 AC-6, AC-7).
inviteSchema.index({ inviterId: 1, expiresAt: -1 });
// The row is deleted 30 days after it expires, so "expired" can still be explained until then.
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: LIFETIME.inviteGraceSeconds });

export type InviteDoc = InferSchemaType<typeof inviteSchema>;
export const Invite: Model<InviteDoc> = (models.Invite as Model<InviteDoc>) ?? model<InviteDoc>("Invite", inviteSchema);
