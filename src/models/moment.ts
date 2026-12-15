import {
  Schema,
  deleteModel,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose";
import { LIMITS, parseEventDate } from "@/lib/data/rules";

const momentSchema = new Schema(
  {
    // Optional (spec 0014): an empty string means "no title". Never left out, so readers can treat it as a string.
    title: {
      type: String,
      trim: true,
      maxlength: LIMITS.titleMax,
      default: "",
    },
    story: { type: String, trim: true, maxlength: LIMITS.storyMax },
    // `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, shown exactly as given (AC-3).
    eventDate: {
      type: String,
      required: true,
      validate: (value: string) => parseEventDate(value) !== null,
    },
    // First day of the period, UTC. Derived by the data layer only, stored so Lifeline can sort on it.
    eventSortKey: { type: Date, required: true },
    place: { type: String, trim: true, maxlength: LIMITS.placeMax },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Includes the author. Access is "is the viewer in this list" (AC-2, AC-7).
    companionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      validate: (ids: unknown[]) =>
        ids.length >= 1 && ids.length <= LIMITS.companionsMax,
    },
    // People the author sent a friend request to and tagged (spec 0006). Not Companions: no read access.
    // Companions plus pending are at most LIMITS.companionsMax.
    pendingCompanionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
      validate: (ids: unknown[]) => ids.length <= LIMITS.companionsMax - 1,
    },
    // Invites sent by email to people with no account yet (spec 0020). Not Companions: no read access. They
    // become Companions when the invite is used and the new account confirms its email. Companions plus both
    // pending lists are at most LIMITS.companionsMax, checked in the data layer.
    pendingInviteIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "Invite" }],
      default: [],
      validate: (ids: unknown[]) => ids.length <= LIMITS.companionsMax - 1,
    },
    // People who liked this Moment, oldest like first (spec 0010). Each is a Companion, once. Lean reads skip
    // defaults, so older Moments may have no field at all: read it as [].
    likedByIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
      validate: (ids: unknown[]) => ids.length <= LIMITS.companionsMax,
    },
    // Set only when the Moment is edited after posting.
    updatedAt: { type: Date },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

// The Hearth: my Moments, newest pinned first, with a stable cursor (AC-8, AC-16).
momentSchema.index({ companionIds: 1, createdAt: -1, _id: -1 });
// Lifeline: Moments in the order they happened (AC-9, AC-16).
momentSchema.index({ companionIds: 1, eventSortKey: 1, _id: 1 });

// Profile pages: what a person authored, newest first (spec 0016).
momentSchema.index({ authorId: 1, createdAt: -1, _id: -1 });

// Finds pending tags when a request is accepted, and counts them for the Circle request line (spec 0006).
momentSchema.index({ authorId: 1, pendingCompanionIds: 1 });

// Finds the Moment an invite came with when the new person confirms their email (spec 0020).
momentSchema.index({ pendingInviteIds: 1 }, { sparse: true });
// Spec 0024: the admin console lists every Moment, newest first.
momentSchema.index({ createdAt: -1, _id: -1 });

// A dev server keeps the first compiled model across hot reloads. Without this, a Moment model compiled before
// `likedByIds` existed would strip it from every update, and likes would silently never save (spec 0010).
if (
  models.Moment &&
  !(
    models.Moment.schema.path("likedByIds") &&
    models.Moment.schema.path("pendingInviteIds") &&
    models.Moment.schema.path("updatedAt")
  )
) {
  deleteModel("Moment");
}

export type MomentDoc = InferSchemaType<typeof momentSchema>;
export const Moment: Model<MomentDoc> =
  (models.Moment as Model<MomentDoc>) ??
  model<MomentDoc>("Moment", momentSchema);
