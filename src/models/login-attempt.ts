import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { THROTTLE } from "@/lib/data/rules";

const loginAttemptSchema = new Schema(
  {
    // `ip:<address>` or `user:<username>`
    key: { type: String, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

// Count recent failures for a key. The same index serves the lookup, and the TTL
// below deletes rows after 15 minutes (AC-13).
loginAttemptSchema.index({ key: 1, at: 1 });
loginAttemptSchema.index({ at: 1 }, { expireAfterSeconds: THROTTLE.windowMs / 1000 });

export type LoginAttemptDoc = InferSchemaType<typeof loginAttemptSchema>;
export const LoginAttempt: Model<LoginAttemptDoc> =
  (models.LoginAttempt as Model<LoginAttemptDoc>) ?? model<LoginAttemptDoc>("LoginAttempt", loginAttemptSchema);
