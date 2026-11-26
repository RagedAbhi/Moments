import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { REQUEST_LIMITS, REQUEST_STATUSES } from "@/lib/data/hold-rules";

// Spec 0025. One request from an authority (police, a court). Written only by `src/lib/data/legal-holds.ts`. The
// request fields are never edited; notes are appended; `status` goes from open to closed once. Nothing a person
// sees ever reads this collection.
const authorityRequestSchema = new Schema(
  {
    reference: { type: String, required: true, trim: true, minlength: 1, maxlength: REQUEST_LIMITS.referenceMax },
    authority: { type: String, required: true, trim: true, minlength: 1, maxlength: REQUEST_LIMITS.authorityMax },
    receivedOn: { type: Date, required: true },
    summary: { type: String, required: true, trim: true, minlength: 1, maxlength: REQUEST_LIMITS.summaryMax },
    status: { type: String, enum: REQUEST_STATUSES, required: true, default: "open" },
    notes: {
      type: [
        new Schema(
          {
            at: { type: Date, required: true },
            by: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
            text: { type: String, required: true, maxlength: REQUEST_LIMITS.noteMax },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    createdAt: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
    closedAt: { type: Date },
    closedBy: { type: Schema.Types.ObjectId, ref: "Admin" },
  },
  { versionKey: false },
);

authorityRequestSchema.index({ status: 1, createdAt: -1, _id: -1 });
authorityRequestSchema.index({ createdAt: -1, _id: -1 });

export type AuthorityRequestDoc = InferSchemaType<typeof authorityRequestSchema>;
export const AuthorityRequest: Model<AuthorityRequestDoc> =
  (models.AuthorityRequest as Model<AuthorityRequestDoc>) ??
  model<AuthorityRequestDoc>("AuthorityRequest", authorityRequestSchema);
