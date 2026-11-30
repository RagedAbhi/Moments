import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIMITS } from "@/lib/data/rules";

const userSchema = new Schema(
  {
    username: {
      type: String,
      // Not required on a purged tombstone (spec 0026).
      required: function (this: { purgedAt?: Date }) {
        return !this.purgedAt;
      },
      lowercase: true,
      trim: true,
      minlength: LIMITS.usernameMin,
      maxlength: LIMITS.usernameMax,
      match: /^[a-z0-9_]+$/,
    },
    displayName: { type: String, required: function (this: { purgedAt?: Date }) { return !this.purgedAt; }, trim: true, minlength: 1, maxlength: LIMITS.displayNameMax },
    // Asked at sign up; the username is made from it. Older accounts have none. Searched along with the display name.
    fullName: { type: String, trim: true, maxlength: 60 },
    passwordHash: { type: String, required: function (this: { purgedAt?: Date }) { return !this.purgedAt; } },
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
    // Spec 0026. The purge claim, the audit number of its `purge.done` line, and the date the account was erased. A purged
    // row is a tombstone: only `_id`, `createdAt`, `deletedAt` and `purgedAt` are left.
    purgeStartedAt: { type: Date },
    stubSeq: { type: Number },
    purgedAt: { type: Date },
    createdAt: { type: Date, default: () => new Date() },
    lastSeenAt: { type: Date },
  },
  { versionKey: false },
);

// AC-1: unique, already lowercased by the schema and the normalizer.
// Spec 0026: partial, so tombstones (no username) do not collide. Built under its own name before the old one is dropped.
userSchema.index({ username: 1 }, { unique: true, name: "username_live_1", partialFilterExpression: { username: { $type: "string" } } });
// Spec 0026: the accounts the purge looks for.
userSchema.index({ purgeAfter: 1 }, { partialFilterExpression: { deletedAt: { $exists: true } } });
// Spec 0017 AC-13: unique among CONFIRMED addresses only, so a typed but unconfirmed address cannot block
// its real owner. Every email lookup includes the same `emailVerifiedAt` date condition so this index is used.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { emailVerifiedAt: { $type: "date" } } });
// Spec 0017 AC-9: a pending account deletes itself when `pendingUntil` passes. Rows without the field are never swept.
userSchema.index({ pendingUntil: 1 }, { expireAfterSeconds: 0 });
// Spec 0024: the admin console lists every person, newest first.
userSchema.index({ createdAt: -1, _id: -1 });

type UserSchemaDoc = InferSchemaType<typeof userSchema>;
/** A live or deleted account. The three fields a tombstone lacks stay required here, so the rest of the app is unchanged. */
export type UserDoc = Omit<UserSchemaDoc, "username" | "displayName" | "passwordHash"> & {
  username: string;
  displayName: string;
  passwordHash: string;
};
/** An account erased by the purge (spec 0026). */
export type TombstoneDoc = Pick<UserSchemaDoc, "createdAt" | "deletedAt" | "purgedAt">;
export const User: Model<UserDoc> =
  (models.User as Model<UserDoc>) ?? (model("User", userSchema) as unknown as Model<UserDoc>);
