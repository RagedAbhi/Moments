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
    // Spec 0017: set at sign up (now plus 7 days), removed when the email is confirmed. Present means the
    // account is pending: it cannot sign in, owns nothing, and the database deletes it when the date passes.
    pendingUntil: { type: Date },
    // Spec 0017 AC-10: who invited this person. The friendship is made when the email is confirmed.
    pendingInviterId: { type: Schema.Types.ObjectId },
    // Spec 0021: Delete my account. `deletedAt` set means the person is hidden from everyone and cannot sign in.
    // `undoUntil` is the end of the self restore window, `purgeAfter` the earliest permanent erase, `deletedBatchId`
    // ties the account to the archive rows it caused, and `deletionDoneAt` is set by the last step (empty means
    // "finish it"). Not `pendingUntil`: that one has a TTL index that erases the row.
    deletedAt: { type: Date },
    undoUntil: { type: Date },
    purgeAfter: { type: Date },
    deletedBatchId: { type: Schema.Types.ObjectId },
    deletionDoneAt: { type: Date },
    // Spec 0025: each time the account's purge date was moved later (an extend, a hold placed or released). Same
    // entry shape as `DeletedItem.extensions`.
    purgeExtensions: {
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
    createdAt: { type: Date, default: () => new Date() },
    lastSeenAt: { type: Date },
  },
  { versionKey: false },
);

// AC-1: unique, already lowercased by the schema and the normalizer.
userSchema.index({ username: 1 }, { unique: true });
// Spec 0017 AC-13: unique among CONFIRMED addresses only, so a typed but unconfirmed address cannot block
// its real owner. Every email lookup includes the same `emailVerifiedAt` date condition so this index is used.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { emailVerifiedAt: { $type: "date" } } });
// Spec 0017 AC-9: a pending account deletes itself when `pendingUntil` passes. Rows without the field are never swept.
userSchema.index({ pendingUntil: 1 }, { expireAfterSeconds: 0 });
// Spec 0024: the admin console lists every person, newest first.
userSchema.index({ createdAt: -1, _id: -1 });

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User: Model<UserDoc> = (models.User as Model<UserDoc>) ?? model<UserDoc>("User", userSchema);
