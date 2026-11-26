import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { AUDIT_ACTOR_KINDS, AUDIT_KINDS, AUDIT_TARGET_KINDS } from "@/lib/data/audit-rules";

// Spec 0023. One line of the audit log. Written only by `recordAudit` in `src/lib/data/audit.ts`; nothing in the app
// updates, replaces or deletes a line, and there is no TTL (a test walks the code to keep it so). Each line holds the
// hash of the one before it, so a changed or removed line breaks the chain.
const auditEventSchema = new Schema(
  {
    seq: { type: Number, required: true },
    v: { type: Number, required: true },
    at: { type: Date, required: true },
    actor: {
      kind: { type: String, enum: AUDIT_ACTOR_KINDS, required: true },
      id: { type: Schema.Types.ObjectId },
      name: { type: String },
    },
    kind: { type: String, enum: AUDIT_KINDS, required: true },
    target: {
      kind: { type: String, enum: AUDIT_TARGET_KINDS },
      id: { type: Schema.Types.ObjectId },
    },
    // Every person involved, stored sorted by their hex text.
    subjectIds: { type: [{ type: Schema.Types.ObjectId }], default: [] },
    reason: { type: String },
    detail: { type: String },
    // Sign in lines only.
    ip: { type: String },
    userAgent: { type: String },
    // The AdminEvent this line mirrors or copies.
    sourceId: { type: Schema.Types.ObjectId },
    prevHash: { type: String, required: true },
    hash: { type: String, required: true },
  },
  { versionKey: false, minimize: false },
);

auditEventSchema.index({ seq: 1 }, { unique: true });
auditEventSchema.index({ sourceId: 1 }, { unique: true, partialFilterExpression: { sourceId: { $exists: true } } });
auditEventSchema.index({ at: -1 });
auditEventSchema.index({ "actor.id": 1, seq: -1 });
auditEventSchema.index({ subjectIds: 1, seq: -1 });
auditEventSchema.index({ "target.id": 1, seq: -1 });
auditEventSchema.index({ kind: 1, seq: -1 });

export type AuditEventDoc = InferSchemaType<typeof auditEventSchema>;
export const AuditEvent: Model<AuditEventDoc> =
  (models.AuditEvent as Model<AuditEventDoc>) ?? model<AuditEventDoc>("AuditEvent", auditEventSchema);
