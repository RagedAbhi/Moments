import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { THROTTLE } from "@/lib/data/rules";

// Counts sign ups per IP address (spec 0003 AC-2). Rows delete themselves after an hour.
const signupAttemptSchema = new Schema(
  {
    ip: { type: String, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

signupAttemptSchema.index({ ip: 1, at: 1 });
signupAttemptSchema.index({ at: 1 }, { expireAfterSeconds: THROTTLE.signupWindowMs / 1000 });

export type SignupAttemptDoc = InferSchemaType<typeof signupAttemptSchema>;
export const SignupAttempt: Model<SignupAttemptDoc> =
  (models.SignupAttempt as Model<SignupAttemptDoc>) ?? model<SignupAttemptDoc>("SignupAttempt", signupAttemptSchema);
