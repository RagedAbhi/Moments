import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { PURGE, PURGE_MODES, PURGE_STATUSES } from "@/lib/data/purge-rules";

const count = { type: Number, default: 0 };

// Spec 0026. One record per run of the daily purge, dry or live. Counts and a failure type only: never ids or content.
const purgeRunSchema = new Schema(
  {
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date },
    mode: { type: String, enum: PURGE_MODES, required: true },
    status: { type: String, enum: PURGE_STATUSES, required: true },
    counts: {
      type: new Schema(
        {
          moments: count,
          echoes: count,
          friendships: count,
          accounts: count,
          restoredCopies: count,
          files: count,
          skippedHeld: count,
          notDue: count,
          left: count,
          failed: count,
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    // The error type name only, never a message.
    failure: { type: String, maxlength: 80 },
    alertSentAt: { type: Date },
    expireAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + PURGE.runKeepDays * 24 * 60 * 60 * 1000),
    },
  },
  { versionKey: false },
);

purgeRunSchema.index({ startedAt: -1 });
// One running record at a time (AC-3).
purgeRunSchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: "running" } });
purgeRunSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export type PurgeRunDoc = InferSchemaType<typeof purgeRunSchema>;
export const PurgeRun: Model<PurgeRunDoc> =
  (models.PurgeRun as Model<PurgeRunDoc>) ?? model<PurgeRunDoc>("PurgeRun", purgeRunSchema);
