import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { ADMIN } from "@/lib/data/admin-rules";

// Spec 0022. A signed in admin. Live only while `expireAt` is in the future; the row is swept a day later so the
// idle end can be recorded once.
const adminSessionSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    tokenHash: { type: String, required: true },
    deviceId: { type: Schema.Types.ObjectId },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastSeenAt: { type: Date, required: true },
    expireAt: { type: Date, required: true },
    ip: { type: String, required: true },
    userAgent: { type: String, default: "" },
  },
  { versionKey: false },
);

adminSessionSchema.index({ tokenHash: 1 }, { unique: true });
adminSessionSchema.index({ adminId: 1 });
adminSessionSchema.index({ deviceId: 1 }, { sparse: true });
adminSessionSchema.index({ expireAt: 1 }, { expireAfterSeconds: ADMIN.sessionKeepSeconds });

export type AdminSessionDoc = InferSchemaType<typeof adminSessionSchema>;
export const AdminSession: Model<AdminSessionDoc> =
  (models.AdminSession as Model<AdminSessionDoc>) ?? model<AdminSessionDoc>("AdminSession", adminSessionSchema);
