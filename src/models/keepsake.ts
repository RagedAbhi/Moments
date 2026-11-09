import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIMITS } from "@/lib/data/rules";

const keepsakeSchema = new Schema(
  {
    // Always set. Deleting a Moment deletes these (AC-10).
    momentId: { type: Schema.Types.ObjectId, ref: "Moment", required: true },
    // Null for the Moment's own photos, set for an Echo's.
    echoId: { type: Schema.Types.ObjectId, ref: "Echo", default: null },
    uploaderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Storage object keys. The key must sit under the Moment's (or Echo's) id and can be saved once (AC-17).
    key: { type: String, required: true },
    thumbKey: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    bytes: { type: Number, required: true },
    caption: { type: String, trim: true, maxlength: LIMITS.captionMax },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

// A Moment's photos in order (read by _id ascending), and "find all to delete" (AC-16).
keepsakeSchema.index({ momentId: 1, _id: 1 });
// Refuse a key saved twice (AC-17).
keepsakeSchema.index({ key: 1 }, { unique: true });
// "Find all to delete" when an Echo is deleted (AC-10, AC-16).
keepsakeSchema.index({ echoId: 1 });

export type KeepsakeDoc = InferSchemaType<typeof keepsakeSchema>;
export const Keepsake: Model<KeepsakeDoc> =
  (models.Keepsake as Model<KeepsakeDoc>) ?? model<KeepsakeDoc>("Keepsake", keepsakeSchema);
