import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// Counts events over a whole day, for limits such as invite emails (spec 0020 AC-11). The 15 minute
// `LoginAttempt` rows are too short lived for that.
const dailyAttemptSchema = new Schema(
  {
    key: { type: String, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

dailyAttemptSchema.index({ key: 1, at: 1 });
// Rows are kept a little over a day, so a count over the last 24 hours never misses one.
dailyAttemptSchema.index({ at: 1 }, { expireAfterSeconds: 25 * 60 * 60 });

export type DailyAttemptDoc = InferSchemaType<typeof dailyAttemptSchema>;
export const DailyAttempt: Model<DailyAttemptDoc> =
  (models.DailyAttempt as Model<DailyAttemptDoc>) ?? model<DailyAttemptDoc>("DailyAttempt", dailyAttemptSchema);
