import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { ADMIN_EVENT_KINDS } from "@/lib/data/admin-rules";

// Spec 0022. The record of every admin sign in step. Written by `recordAdminEvent`; nothing in the app updates or
// deletes a row, and there is no TTL (a test walks the code to keep it so).
const adminEventSchema = new Schema(
  {
    at: { type: Date, required: true, default: () => new Date() },
    kind: { type: String, enum: ADMIN_EVENT_KINDS, required: true },
    // Left out for an unknown username. The typed text is never stored.
    adminId: { type: Schema.Types.ObjectId },
    ip: { type: String, required: true },
    userAgent: { type: String, default: "" },
    detail: { type: String, maxlength: 100 },
  },
  { versionKey: false },
);

adminEventSchema.index({ at: -1 });
adminEventSchema.index({ adminId: 1, at: -1 });

export type AdminEventDoc = InferSchemaType<typeof adminEventSchema>;
export const AdminEvent: Model<AdminEventDoc> =
  (models.AdminEvent as Model<AdminEventDoc>) ?? model<AdminEventDoc>("AdminEvent", adminEventSchema);
