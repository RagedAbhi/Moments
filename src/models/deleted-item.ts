import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { ADMIN_REASON_TYPES } from "@/lib/data/admin-rules";

export const DELETED_KINDS = ["moment", "echo", "friendship"] as const;
export const DELETED_REASONS = ["author_delete", "moment_author_removed_echo", "account_deleted", "admin"] as const;
export type DeletedKind = (typeof DELETED_KINDS)[number];
export type DeletedReason = (typeof DELETED_REASONS)[number];

// Spec 0021. A full copy of something a person deleted. Nothing here is shown to people: only
// `src/lib/data/retention.ts` writes it; the admin console (`admin-console.ts`, spec 0024) also reads it.
const deletedItemSchema = new Schema(
  {
    kind: { type: String, enum: DELETED_KINDS, required: true },
    // The original _id, reused when the item is restored.
    sourceId: { type: Schema.Types.ObjectId, required: true },
    // The author. For a friendship row: the person whose account was deleted.
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    momentId: { type: Schema.Types.ObjectId },
    // moment: { moment, echoes[], keepsakes[] }. echo: { echo, keepsakes[] }. friendship: the row.
    snapshot: { type: Schema.Types.Mixed, required: true },
    deletedAt: { type: Date, required: true },
    deletedBy: {
      type: new Schema(
        { kind: { type: String, enum: ["user", "admin", "system"], required: true }, id: { type: Schema.Types.ObjectId, default: null } },
        { _id: false },
      ),
      required: true,
    },
    reason: { type: String, enum: DELETED_REASONS, required: true },
    reasonNote: { type: String, maxlength: 500 },
    // Spec 0024. Set only when `reason` is `admin`: the kind of reason the admin picked.
    adminReasonType: { type: String, enum: ADMIN_REASON_TYPES },
    // The account deletion that caused this row.
    batchId: { type: Schema.Types.ObjectId },
    // deletedAt plus the retention days, stored per row so a later setting change never shortens it (AC-4).
    purgeAfter: { type: Date, required: true },
    // Every user id found in the snapshot, for "everything about person X" (AC-18).
    subjectIds: { type: [{ type: Schema.Types.ObjectId }], default: [] },
    // On a friendship row of a deleted account: the Moments where that person was a pending tag.
    pendingTagMomentIds: { type: [{ type: Schema.Types.ObjectId }], default: undefined },
    restoredAt: { type: Date },
    // Each time `extendPurge` moved `purgeAfter` later: who, why, and from when to when. Feature 32 keeps the audit log.
    extensions: {
      type: [
        new Schema(
          {
            at: { type: Date, required: true },
            by: { kind: { type: String, required: true }, id: { type: Schema.Types.ObjectId, default: null } },
            note: { type: String, required: true, maxlength: 500 },
            from: { type: Date, required: true },
            to: { type: Date, required: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    // Spec 0026. The purge claim: set once the row is being erased for good. A claimed row cannot be restored, held or extended.
    purgeStartedAt: { type: Date },
    // Spec 0026. The audit number of the `purge.done` line, so a resumed erase never writes a second one.
    stubSeq: { type: Number },
    // Spec 0026. Set while a restore of this row is running, so the purge does not claim it in the middle.
    restoringAt: { type: Date },
    // True while the row is the live archive row. Unset on restore, so only one live row exists per item.
    active: { type: Boolean },
  },
  { versionKey: false },
);

deletedItemSchema.index({ kind: 1, sourceId: 1 }, { unique: true, partialFilterExpression: { active: true } });
deletedItemSchema.index({ purgeAfter: 1 });
// Spec 0024: the console lists active rows of one kind, newest delete first.
deletedItemSchema.index({ kind: 1, active: 1, deletedAt: -1, _id: -1 });
deletedItemSchema.index({ ownerId: 1, deletedAt: -1 });
deletedItemSchema.index({ batchId: 1 }, { sparse: true });
// Spec 0026: the claimed rows a purge resumes, and the due rows it looks for.
deletedItemSchema.index({ purgeStartedAt: 1 }, { sparse: true });
deletedItemSchema.index({ purgeAfter: 1, active: 1 });
deletedItemSchema.index({ subjectIds: 1 });

export type DeletedItemDoc = InferSchemaType<typeof deletedItemSchema>;
export const DeletedItem: Model<DeletedItemDoc> =
  (models.DeletedItem as Model<DeletedItemDoc>) ?? model<DeletedItemDoc>("DeletedItem", deletedItemSchema);
