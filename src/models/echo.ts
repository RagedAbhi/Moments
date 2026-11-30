import { Schema, deleteModel, model, models, type InferSchemaType, type Model } from "mongoose";
import { LIMITS } from "@/lib/data/rules";

const echoSchema = new Schema(
  {
    momentId: { type: Schema.Types.ObjectId, ref: "Moment", required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.echoTextMax },
    // Friends of both authors. Gives read access to the Moment, never stored on the Moment (AC-7).
    mentionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      validate: (ids: unknown[]) => ids.length <= LIMITS.mentionsMax,
    },
    // People who liked this Echo, oldest like first. Each is a Companion of the Moment, once.
    likedByIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    createdAt: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

// A Moment's Echoes in order (AC-16).
// The trailing _id is the tie breaker the query sorts on, so no in memory sort is needed.
echoSchema.index({ momentId: 1, createdAt: 1, _id: 1 });
// "May this person read this Moment because they were mentioned" (AC-7, AC-16).
echoSchema.index({ momentId: 1, mentionIds: 1 });
// The "Mentioned in" list (AC-7, AC-16).
echoSchema.index({ mentionIds: 1, createdAt: -1, _id: -1 });
// Spec 0024: the admin console lists every Echo, newest first.
echoSchema.index({ createdAt: -1, _id: -1 });

// A model compiled before `likedByIds` existed would strip it from updates, so likes would silently never save.
if (models.Echo && !models.Echo.schema.path("likedByIds")) deleteModel("Echo");

export type EchoDoc = InferSchemaType<typeof echoSchema>;
export const Echo: Model<EchoDoc> = (models.Echo as Model<EchoDoc>) ?? model<EchoDoc>("Echo", echoSchema);
