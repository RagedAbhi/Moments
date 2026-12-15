"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isDataError } from "@/lib/data/errors";
import {
  sendAdditionalMomentInvites,
  sendMomentInvites,
  type InviteOutcome,
} from "@/lib/data/invite-mail";
import {
  deleteMoment,
  getEditableMoment,
  getMoment,
  pinMoment,
  updateMoment,
  type PinMomentInput,
} from "@/lib/data/moments";
import { classifyTaggable, resolvePendingTags } from "@/lib/data/tags";
import { LIMITS, isMomentKeepsakeKey, parseEventDate } from "@/lib/data/rules";
import { toEventDate, YEAR_MESSAGE } from "@/lib/event-date";
import { MESSAGES, photoMissing } from "@/lib/messages";
import { objectSize, signedPhotoUrl } from "@/lib/storage";
import { checkReservation } from "@/lib/reservation";
import { getCurrentUser, verifySession } from "@/lib/session";

// New Moment (spec 0006). The viewer always comes from the session, never from the form.
// This action answers a signed out person with data (`signed_out`) instead of redirecting,
// because a redirect would hand the form an HTML page (AC-12).

export type CreateResult =
  | {
      status: "error";
      message: string;
      fields?: Record<string, string>;
      photoIndex?: number;
      badPeople?: string[];
    }
  | { status: "signed_out" }
  // Spec 0020 AC-5, AC-12: with invitees the Moment is saved and the results come back, because a redirect cannot
  // carry them. The screen goes to `path` itself, after showing any invite that could not be sent.
  | { status: "shared"; path: string; inviteResults: InviteOutcome[] };

const optionalNumberText = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v) => (v === undefined ? "" : String(v)));

const keepsakeSchema = z.object({
  key: z.string().max(200),
  thumbKey: z.string().max(220),
  width: z.number().int().positive().max(LIMITS.keepsakeSideMax),
  height: z.number().int().positive().max(LIMITS.keepsakeSideMax),
  bytes: z.number().int().positive().max(LIMITS.keepsakeBytesMax),
});

const createSchema = z.object({
  id: z.string().max(40),
  token: z.string().max(512),
  title: z
    .string()
    .trim()
    .max(LIMITS.titleMax, `Use ${LIMITS.titleMax} characters or fewer.`)
    .optional()
    .transform((v) => v ?? ""),
  year: optionalNumberText,
  month: optionalNumberText,
  day: optionalNumberText,
  story: z
    .string()
    .max(LIMITS.storyMax, `Use ${LIMITS.storyMax} characters or fewer.`)
    .optional(),
  place: z
    .string()
    .max(LIMITS.placeMax, `Use ${LIMITS.placeMax} characters or fewer.`)
    .optional(),
  companionIds: z
    .array(z.string().max(40))
    .max(LIMITS.companionsMax - 1, MESSAGES.tooManyCompanions),
  // Spec 0020: addresses of people with no account to invite once the Moment is saved. Lowercased strings only.
  // The combined limit of 30 people is checked in the data layer, per invite.
  inviteEmails: z
    .array(z.string().max(254))
    .max(LIMITS.companionsMax - 1, MESSAGES.tooManyCompanions)
    .optional()
    .transform((v) => v ?? []),
  keepsakes: z.array(keepsakeSchema).max(LIMITS.momentKeepsakesMax),
});

export type CreateInput = z.input<typeof createSchema>;

const fail = (
  message: string,
  extra: {
    fields?: Record<string, string>;
    photoIndex?: number;
    badPeople?: string[];
  } = {},
): CreateResult => ({
  status: "error",
  message,
  ...extra,
});

export type UpdateInput = CreateInput;

type ParsedMomentInput = z.infer<typeof createSchema> & { eventDate: string };

function validateMomentActionInput(
  viewerId: string,
  input: CreateInput,
): { ok: true; data: ParsedMomentInput } | { ok: false; error: CreateResult } {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const name = String(issue.path[0] ?? "form");
      if (name === "id" || name === "token")
        return { ok: false, error: fail(MESSAGES.badReservation) };
      fields[name === "keepsakes" ? "photos" : name] ??= issue.message;
    }
    return { ok: false, error: fail(MESSAGES.momentInvalid, { fields }) };
  }
  const data = parsed.data;

  // The token must be genuine and belong to this person and this Moment id. Age does not matter
  // here: the token only guards upload links.
  if (!checkReservation(data.token, viewerId, data.id).valid) {
    return { ok: false, error: fail(MESSAGES.badReservation) };
  }

  const eventDate = toEventDate({
    year: data.year,
    month: data.month,
    day: data.day,
  });
  if (eventDate === null)
    return {
      ok: false,
      error: fail(MESSAGES.momentInvalid, { fields: { date: YEAR_MESSAGE } }),
    };
  if (!parseEventDate(eventDate)) {
    return {
      ok: false,
      error: fail(MESSAGES.momentInvalid, {
        fields: { date: "That date does not exist. Pick another day." },
      }),
    };
  }

  return { ok: true, data: { ...data, eventDate } };
}

export async function createMomentAction(
  input: CreateInput,
): Promise<CreateResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };

  const checked = validateMomentActionInput(viewer.id, input);
  if (!checked.ok) return checked.error;
  const data = checked.data;

  // (2) A repeat save (double tap, or a retry after a lost reply) opens the Moment already made. Any invites made
  // for it are returned as they are, and nothing is sent a second time (spec 0020 AC-12).
  if (await existingOwnMoment(viewer.id, data.id))
    return finish(viewer, data.id, data.inviteEmails);

  // (3) Check each photo at the declared size, so the failing photo can be named. Only keys under
  // this Moment's own folder are asked about; anything else is refused without touching storage.
  for (const [index, k] of data.keepsakes.entries()) {
    if (!isMomentKeepsakeKey(k.key, data.id))
      return fail(MESSAGES.momentInvalid, { photoIndex: index });
    const bytes = await objectSize(k.key);
    if (bytes === null || bytes !== k.bytes)
      return fail(photoMissing(index + 1), { photoIndex: index });
  }

  // (4) Sort the tagged people. Anyone who is not a friend or a pending request is named so the chip can be marked.
  const tagged = await classifyTaggable(viewer.id, data.companionIds);
  if (tagged.invalid.length > 0) {
    return fail(MESSAGES.cannotTag, {
      fields: { companions: MESSAGES.cannotTag },
      badPeople: tagged.invalid,
    });
  }

  // (5) Save.
  const moment: PinMomentInput = {
    id: data.id,
    title: data.title,
    eventDate: data.eventDate,
    story: data.story,
    place: data.place,
    companionIds: data.companionIds,
    keepsakes: data.keepsakes,
  };
  try {
    await pinMoment(viewer.id, moment);
  } catch (error) {
    // (6) A second save that raced the first: if the Moment is there and mine, open it.
    if (
      isDataError(error, "MOMENT_EXISTS") ||
      isDataError(error, "INVALID_KEEPSAKE")
    ) {
      if (await existingOwnMoment(viewer.id, data.id))
        return finish(viewer, data.id, data.inviteEmails);
    }
    // The request was cancelled or declined between sorting and saving.
    if (isDataError(error, "NOT_A_FRIEND"))
      return fail(MESSAGES.cannotTag, {
        fields: { companions: MESSAGES.cannotTag },
      });
    if (isDataError(error, "MOMENT_EMPTY")) return fail(MESSAGES.momentEmpty);
    if (isDataError(error, "MISSING_OBJECT")) return fail(photoMissing(1));
    if (isDataError(error, "MOMENT_EXISTS"))
      return fail(MESSAGES.badReservation);
    if (
      isDataError(error, "INVALID_MOMENT") ||
      isDataError(error, "INVALID_KEEPSAKE")
    )
      return fail(MESSAGES.momentInvalid);
    throw error;
  }

  // (7) Someone who accepted in the instant between sorting and saving is moved to Companions now.
  // resolvePendingTags checks the friendship itself, so a still pending request is left alone.
  for (const personId of tagged.pending) {
    try {
      await resolvePendingTags(viewer.id, personId);
    } catch (error) {
      console.error(
        "pending tag update failed",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }

  return finish(viewer, data.id, data.inviteEmails);
}

/**
 * Updates an existing Moment (author only). Returns `signed_out` instead of redirecting when the
 * session ended so the browser keeps the edits and lets the author sign back in.
 */
export async function updateMomentAction(
  input: UpdateInput,
): Promise<CreateResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };

  const checked = validateMomentActionInput(viewer.id, input);
  if (!checked.ok) return checked.error;
  const data = checked.data;

  let existing;
  try {
    existing = await getEditableMoment(viewer.id, data.id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return fail(MESSAGES.momentGone);
    throw error;
  }

  // Only newly uploaded photos need a storage check; already-saved Keepsakes are verified in updateMoment.
  const existingKeys = new Set(existing.keepsakes.map((k) => k.key));
  for (const [index, k] of data.keepsakes.entries()) {
    if (!isMomentKeepsakeKey(k.key, data.id))
      return fail(MESSAGES.momentInvalid, { photoIndex: index });
    if (!existingKeys.has(k.key)) {
      const bytes = await objectSize(k.key);
      if (bytes === null || bytes !== k.bytes)
        return fail(photoMissing(index + 1), { photoIndex: index });
    }
  }

  // Existing Companions stay allowed (even if no longer friends); new tags must be friends or pending requests.
  const existingCompanionIds = new Set(existing.companions.map((c) => c.id));
  const newTagIds = data.companionIds.filter(
    (id) => !existingCompanionIds.has(id),
  );
  const tagged = await classifyTaggable(viewer.id, newTagIds);
  if (tagged.invalid.length > 0) {
    return fail(MESSAGES.cannotTag, {
      fields: { companions: MESSAGES.cannotTag },
      badPeople: tagged.invalid,
    });
  }

  try {
    await updateMoment(viewer.id, {
      id: data.id,
      title: data.title,
      eventDate: data.eventDate,
      story: data.story,
      place: data.place,
      companionIds: data.companionIds,
      keepsakes: data.keepsakes,
    });
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return fail(MESSAGES.momentGone);
    if (isDataError(error, "NOT_A_FRIEND"))
      return fail(MESSAGES.cannotTag, {
        fields: { companions: MESSAGES.cannotTag },
      });
    if (isDataError(error, "MOMENT_EMPTY")) return fail(MESSAGES.momentEmpty);
    if (isDataError(error, "MISSING_OBJECT")) return fail(photoMissing(1));
    if (
      isDataError(error, "INVALID_MOMENT") ||
      isDataError(error, "INVALID_KEEPSAKE")
    )
      return fail(MESSAGES.momentInvalid);
    throw error;
  }

  for (const personId of tagged.pending) {
    try {
      await resolvePendingTags(viewer.id, personId);
    } catch (error) {
      console.error(
        "pending tag update failed",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }

  return finishEdit(viewer, data.id, data.inviteEmails);
}

/**
 * The end of a save. Without invitees it redirects, as before. With them it sends the invite emails (the Moment and
 * its photos are already saved, so a mail problem can never undo it) and returns the results for the screen to show.
 * A repeat save finds the invites already made for this Moment, and `sendMomentInvites` sends nothing again.
 */
async function finish(
  viewer: { id: string; displayName: string },
  momentId: string,
  inviteEmails: string[],
): Promise<CreateResult> {
  revalidatePath("/");
  if (inviteEmails.length === 0) redirect(sharedPath(momentId));

  let inviteResults: InviteOutcome[];
  try {
    inviteResults = await sendMomentInvites(viewer, momentId, inviteEmails);
  } catch (error) {
    // Type only. The Moment is saved, so say each invite failed and let Try again handle it.
    console.error(
      "invite emails failed",
      error instanceof Error ? error.name : "unknown",
    );
    inviteResults = inviteEmails.map((email) => ({
      status: "failed" as const,
      email,
    }));
  }
  return { status: "shared", path: sharedPath(momentId), inviteResults };
}

async function finishEdit(
  viewer: { id: string; displayName: string },
  momentId: string,
  inviteEmails: string[],
): Promise<CreateResult> {
  revalidatePath("/", "layout");
  const target = editedPath(momentId);
  if (inviteEmails.length === 0) redirect(target);

  let inviteResults: InviteOutcome[];
  try {
    inviteResults = await sendAdditionalMomentInvites(
      viewer,
      momentId,
      inviteEmails,
    );
  } catch (error) {
    console.error(
      "invite emails failed",
      error instanceof Error ? error.name : "unknown",
    );
    inviteResults = inviteEmails.map((email) => ({
      status: "failed" as const,
      email,
    }));
  }
  if (inviteResults.length === 0) redirect(target);
  return { status: "shared", path: target, inviteResults };
}

// Design test: after sharing, back to the Hearth with the new post highlighted.
const sharedPath = (id: string) => `/?shared=${id}`;
const editedPath = (id: string) => `/moments/${id}?edited=1`;

async function existingOwnMoment(
  viewerId: string,
  id: string,
): Promise<boolean> {
  try {
    const moment = await getMoment(viewerId, id);
    return moment.authorId === viewerId;
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return false;
    throw error;
  }
}

/**
 * AC-15. The full size link for the photo viewer, made only after the access check passes and only
 * for a key that is one of this Moment's own photos. Anything else is null.
 */
export async function fullPhotoUrlAction(
  momentId: string,
  key: string,
): Promise<string | null> {
  const viewer = await getCurrentUser();
  if (!viewer || typeof momentId !== "string" || typeof key !== "string")
    return null;
  try {
    const moment = await getMoment(viewer.id, momentId);
    if (!moment.keepsakes.some((k) => k.key === key)) return null;
    return await signedPhotoUrl(key);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return null;
    throw error;
  }
}

export type DeleteResult = { message: string };

/** AC-16. Author only (the data layer refuses anyone else). Returns to the Hearth with a message. */
export async function deleteMomentAction(id: string): Promise<DeleteResult> {
  const viewer = await verifySession();
  try {
    await deleteMoment(viewer.id, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND"))
      return {
        message: "This Moment could not be deleted. It may already be gone.",
      };
    // Spec 0023: no audit line, no delete.
    if (isDataError(error, "AUDIT_FAILED"))
      return { message: MESSAGES.auditFailed };
    throw error;
  }
  revalidatePath("/", "layout");
  redirect("/?deleted=1");
}
