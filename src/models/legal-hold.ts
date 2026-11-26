import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { HOLD_TARGET_KINDS, REQUEST_LIMITS } from "@/lib/data/hold-rules";

// Spec 0025. One hold on one deleted target, under one request. A hold is never edited or deleted: it changes only by
// being released (`active` unset). `isHeld` in `legal-holds.ts` reads only this collection. Nothing a person sees reads it.
const legalHoldSchema = new Schema(
  {
    requestId: { type: Schema.Types.ObjectId, ref: "AuthorityRequest", required: true },
    targetKind: { type: String, enum: HOLD_TARGET_KINDS, required: true },
    // moment, echo: the archive row's `sourceId`. account: the user id.
    targetId: { type: Schema.Types.ObjectId, required: true },
    // moment, echo only: the held DeletedItem.
    archiveId: { type: Schema.Types.ObjectId },
    // account only: `User.deletedBatchId` at the time.
    batchId: { type: Schema.Types.ObjectId },
    reason: { type: String, required: true, maxlength: REQUEST_LIMITS.reasonMax },
    placedAt: { type: Date, required: true },
    placedBy: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    // True while held, unset on release.
    active: { type: Boolean },
    releasedAt: { type: Date },
    releasedBy: { type: Schema.Types.ObjectId, ref: "Admin" },
    releaseReason: { type: String, maxlength: REQUEST_LIMITS.reasonMax },
  },
  { versionKey: false },
);

legalHoldSchema.index({ targetKind: 1, targetId: 1, active: 1 });
// One live hold per request and target.
legalHoldSchema.index(
  { requestId: 1, targetKind: 1, targetId: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
legalHoldSchema.index({ batchId: 1, active: 1 }, { sparse: true });
legalHoldSchema.index({ requestId: 1, placedAt: -1 });

export type LegalHoldDoc = InferSchemaType<typeof legalHoldSchema>;
export const LegalHold: Model<LegalHoldDoc> =
  (models.LegalHold as Model<LegalHoldDoc>) ?? model<LegalHoldDoc>("LegalHold", legalHoldSchema);
