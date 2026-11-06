import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// `friend_reset` (spec 0003): a reset link a friend made for someone with no verified email.
export const EMAIL_TOKEN_PURPOSES = ["verify", "reset", "friend_reset"] as const;
export type EmailTokenPurpose = (typeof EMAIL_TOKEN_PURPOSES)[number];

const emailTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    purpose: { type: String, enum: EMAIL_TOKEN_PURPOSES, required: true },
    // SHA 256 of the raw token. The raw value only ever travels in the link.
    tokenHash: { type: String, required: true },
    // `verify` only: the new address, saved on the user only when the link is confirmed (0003 AC-8).
    email: { type: String, lowercase: true, trim: true },
    // `friend_reset` only: the friend who made the link, shown in the notice (0003 AC-11).
    issuedById: { type: Schema.Types.ObjectId, ref: "User" },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

// Redeem a token (AC-15, AC-16).
emailTokenSchema.index({ tokenHash: 1 }, { unique: true });
// Replace a person's pending verify token (0003).
emailTokenSchema.index({ userId: 1, purpose: 1 });
// Expired rows delete themselves.
emailTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type EmailTokenDoc = InferSchemaType<typeof emailTokenSchema>;
export const EmailToken: Model<EmailTokenDoc> =
  (models.EmailToken as Model<EmailTokenDoc>) ?? model<EmailTokenDoc>("EmailToken", emailTokenSchema);
