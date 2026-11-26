import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

// Spec 0022. The owner's own account, kept apart from `User`. Made only by `pnpm admin:create`.
const adminSchema = new Schema(
  {
    username: { type: String, required: true },
    email: { type: String, required: true },
    passwordHash: { type: String, required: true },
    createdAt: { type: Date, required: true, default: () => new Date() },
    lastSignInAt: { type: Date },
    previousSignInAt: { type: Date },
  },
  { versionKey: false },
);

adminSchema.index({ username: 1 }, { unique: true });

export type AdminDoc = InferSchemaType<typeof adminSchema>;
export const Admin: Model<AdminDoc> = (models.Admin as Model<AdminDoc>) ?? model<AdminDoc>("Admin", adminSchema);
