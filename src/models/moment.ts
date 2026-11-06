import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIMITS, parseEventDate } from "@/lib/data/rules";

const momentSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.titleMax },
    story: { type: String, trim: true, maxlength: LIMITS.storyMax },
    // `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, shown exactly as given (AC-3).
    eventDate: { type: String, required: true, validate: (value: string) => parseEventDate(value) !== null },
    // First day of the period, UTC. Derived by the data layer only, stored so Lifeline can sort on it.
    eventSortKey: { type: Date, required: true },
    place: { type: String, trim: true, maxlength: LIMITS.placeMax },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Includes the author. Access is "is the viewer in this list" (AC-2, AC-7).
    companionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      validate: (ids: unknown[]) => ids.length >= 1 && ids.length <= LIMITS.companionsMax,
    },
    // No updatedAt: Moments cannot be edited in Release 1.
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

// The Hearth: my Moments, newest pinned first, with a stable cursor (AC-8, AC-16).
momentSchema.index({ companionIds: 1, createdAt: -1, _id: -1 });
// Lifeline: Moments in the order they happened (AC-9, AC-16).
momentSchema.index({ companionIds: 1, eventSortKey: 1, _id: 1 });

export type MomentDoc = InferSchemaType<typeof momentSchema>;
export const Moment: Model<MomentDoc> = (models.Moment as Model<MomentDoc>) ?? model<MomentDoc>("Moment", momentSchema);
