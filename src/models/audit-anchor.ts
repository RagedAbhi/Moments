import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// Spec 0023 AC-12. Where the chain starts after the purge of feature 35 has removed old lines: the number, hash and
// time of the newest removed line, signed with `mac`. Nothing in feature 32 writes this row.
const auditAnchorSchema = new Schema(
  {
    key: { type: String, required: true, default: "anchor" },
    seq: { type: Number, required: true },
    hash: { type: String, required: true },
    at: { type: Date, required: true },
    mac: { type: String, required: true },
  },
  { versionKey: false },
);

auditAnchorSchema.index({ key: 1 }, { unique: true });

export type AuditAnchorDoc = InferSchemaType<typeof auditAnchorSchema>;
export const AuditAnchor: Model<AuditAnchorDoc> =
  (models.AuditAnchor as Model<AuditAnchorDoc>) ?? model<AuditAnchorDoc>("AuditAnchor", auditAnchorSchema);
