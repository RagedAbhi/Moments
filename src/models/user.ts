import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIMITS } from "@/lib/data/rules";

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      minlength: LIMITS.usernameMin,
      maxlength: LIMITS.usernameMax,
      match: /^[a-z0-9_]+$/,
    },
    displayName: { type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.displayNameMax },
    passwordHash: { type: String, required: true },
    sessionVersion: { type: Number, default: 0 },
    email: { type: String, lowercase: true, trim: true },
    emailVerifiedAt: { type: Date },
    colour: { type: String },
    emoji: { type: String },
    avatar: { type: new Schema({ key: String, thumbKey: String }, { _id: false }) },
    // Set by a friend reset, cleared when dismissed (spec 0003 AC-11).
    passwordReset: { type: new Schema({ byId: Schema.Types.ObjectId, at: Date }, { _id: false }) },
    createdAt: { type: Date, default: () => new Date() },
    lastSeenAt: { type: Date },
  },
  { versionKey: false },
);

// AC-1: unique, already lowercased by the schema and the normalizer.
userSchema.index({ username: 1 }, { unique: true });
// Unique only where an email is stored, so people without one do not collide.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User: Model<UserDoc> = (models.User as Model<UserDoc>) ?? model<UserDoc>("User", userSchema);
