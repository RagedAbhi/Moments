import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// Spec 0022. The emailed 6 digit code, as an HMAC. One row per admin, replaced when a new code is sent.
const adminCodeSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    challengeHash: { type: String, required: true },
    codeHash: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    wrongTries: { type: Number, required: true, default: 0 },
  },
  { versionKey: false },
);

adminCodeSchema.index({ adminId: 1 }, { unique: true });
adminCodeSchema.index({ challengeHash: 1 });
adminCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AdminCodeDoc = InferSchemaType<typeof adminCodeSchema>;
export const AdminCode: Model<AdminCodeDoc> =
  (models.AdminCode as Model<AdminCodeDoc>) ?? model<AdminCodeDoc>("AdminCode", adminCodeSchema);
