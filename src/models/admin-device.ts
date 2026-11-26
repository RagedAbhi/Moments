import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// Spec 0022. A remembered device: skips the emailed code for 30 days, never the password.
const adminDeviceSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    tokenHash: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String, default: "" },
  },
  { versionKey: false },
);

adminDeviceSchema.index({ tokenHash: 1 }, { unique: true });
adminDeviceSchema.index({ adminId: 1 });
adminDeviceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AdminDeviceDoc = InferSchemaType<typeof adminDeviceSchema>;
export const AdminDevice: Model<AdminDeviceDoc> =
  (models.AdminDevice as Model<AdminDeviceDoc>) ?? model<AdminDeviceDoc>("AdminDevice", adminDeviceSchema);
