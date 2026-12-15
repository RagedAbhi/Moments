import "server-only";
import { EmailSendError, sendInviteEmail } from "@/lib/email";
import { formatEventDate } from "@/lib/event-date";
import { blurPhoto } from "@/lib/invite-photo";
import { readObject } from "@/lib/storage";
import { connectDb } from "@/lib/db";
import { Keepsake } from "@/models/keepsake";
import { Moment } from "@/models/moment";
import { isDataError } from "./errors";
import {
  cancelInvite,
  createEmailInvite,
  getOwnOpenEmailInvite,
  listMomentInvites,
  markInviteEmailSent,
} from "./invites";
import { parseObjectId } from "./ids";

// Sends the invite emails (spec 0020). The rules (limits, the address, the Moment's places) are in `invites.ts`;
// this file makes the invite, sends the mail, and records whether it went out. It never logs an address, a token,
// a link or a body, and a failure to send is a result the caller shows, not an exception.

export type InviteOutcome =
  /** Mailed. `expiresAt` is for the "works until" line. */
  | { status: "sent"; email: string; inviteId: string; expiresAt: string }
  /** The invite exists (it came with a Moment) but the mail did not go. Try again makes a new one. */
  | { status: "failed"; email: string; inviteId?: string }
  | {
      status:
        | "invalid"
        | "throttled"
        | "exists"
        | "already_sent"
        | "limit"
        | "moment_full";
      email: string;
    };

type Viewer = { id: string; displayName: string };

/** The Moment's first photo as a blurred JPEG, or undefined when it has none or cannot be made (AC-5, AC-6). */
async function blurredFirstPhoto(
  momentId: string,
): Promise<Buffer | undefined> {
  const id = parseObjectId(momentId);
  if (!id) return undefined;
  try {
    await connectDb();
    // The photos in the order shown on the Moment: lowest id first, the Moment's own (not an Echo's).
    const first = await Keepsake.findOne(
      { momentId: id, echoId: null },
      { thumbKey: 1, key: 1 },
    )
      .sort({ _id: 1 })
      .lean();
    if (!first) return undefined;
    // The small copy is enough, because the picture is shrunk to a few pixels anyway.
    return await blurPhoto(await readObject(first.thumbKey || first.key));
  } catch {
    // Never fail the invite over the picture, and never log the photo's key.
    return undefined;
  }
}

/**
 * AC-2, AC-5, AC-12. Makes an invite for one address and mails it. Without `momentId` it is the first email and
 * a failed send leaves no open invite. With `momentId` it is the second email built around that Moment, and a
 * failed send keeps the invite (the Moment is already saved) so Try again can replace it.
 */
export async function sendEmailInvite(
  viewer: Viewer,
  rawEmail: string,
  opts: { momentId?: string } = {},
): Promise<InviteOutcome> {
  const typed =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  let invite;
  try {
    invite = await createEmailInvite(viewer.id, rawEmail, opts);
  } catch (error) {
    if (isDataError(error, "INVALID_EMAIL"))
      return { status: "invalid", email: typed };
    if (isDataError(error, "THROTTLED"))
      return { status: "throttled", email: typed };
    if (isDataError(error, "INVITE_EMAIL_EXISTS"))
      return { status: "exists", email: typed };
    if (isDataError(error, "INVITE_ALREADY_SENT"))
      return { status: "already_sent", email: typed };
    if (isDataError(error, "INVITE_EMAIL_LIMIT"))
      return { status: "limit", email: typed };
    if (isDataError(error, "INVALID_MOMENT"))
      return { status: "moment_full", email: typed };
    throw error;
  }

  let momentDate: string | undefined;
  let photo: Buffer | undefined;
  if (opts.momentId) {
    await connectDb();
    const moment = await Moment.findById(opts.momentId, {
      eventDate: 1,
    }).lean();
    if (moment) {
      momentDate = formatEventDate(moment.eventDate);
      photo = await blurredFirstPhoto(opts.momentId);
    }
  }

  try {
    await sendInviteEmail({
      to: invite.email,
      token: invite.token,
      inviterName: viewer.displayName,
      momentDate,
      photo,
    });
  } catch (error) {
    if (!(error instanceof EmailSendError))
      console.error("[invite] mail failed: unexpected error");
    if (opts.momentId)
      return { status: "failed", email: invite.email, inviteId: invite.id };
    // No Moment to keep it for: leave nothing open that was never delivered.
    await cancelInvite(viewer.id, invite.id).catch(() => undefined);
    return { status: "failed", email: invite.email };
  }

  await markInviteEmailSent(invite.id);
  return {
    status: "sent",
    email: invite.email,
    inviteId: invite.id,
    expiresAt: invite.expiresAt.toISOString(),
  };
}

/**
 * AC-12, AC-14. Resend (or Try again): makes a new invite for the same address, mails it, and only then cancels
 * the old one, because the old token cannot be reused. An invite that was sent less than a day ago is refused by
 * the once per address rule, so Resend is only possible after 24 hours; one whose mail failed can be tried again at once.
 */
export async function resendEmailInvite(
  viewer: Viewer,
  inviteId: string,
): Promise<InviteOutcome> {
  const old = await getOwnOpenEmailInvite(viewer.id, inviteId);
  const outcome = await sendEmailInvite(
    viewer,
    old.email,
    old.momentId ? { momentId: old.momentId } : {},
  );
  if (
    outcome.status === "sent" ||
    (outcome.status === "failed" && outcome.inviteId)
  ) {
    await cancelInvite(viewer.id, old.id).catch(() => undefined);
  }
  return outcome;
}

/**
 * AC-5, AC-12. Sends the invites that came with a Moment, once it and its photos are saved. A failure on one
 * address never stops the others and never undoes the Moment. A repeat save (a double tap) finds the invites
 * already made for this Moment and returns them without sending anything again.
 */
export async function sendMomentInvites(
  viewer: Viewer,
  momentId: string,
  rawEmails: readonly string[],
): Promise<InviteOutcome[]> {
  const emails = [
    ...new Set(
      rawEmails
        .map((e) => (typeof e === "string" ? e.trim().toLowerCase() : ""))
        .filter(Boolean),
    ),
  ];
  if (emails.length === 0) return [];

  const existing = await listMomentInvites(viewer.id, momentId);
  if (existing.length > 0) {
    return existing.map((i) =>
      i.sent
        ? {
            status: "sent" as const,
            email: i.email,
            inviteId: i.id,
            expiresAt: "",
          }
        : { status: "failed" as const, email: i.email, inviteId: i.id },
    );
  }

  const results: InviteOutcome[] = [];
  for (const email of emails)
    results.push(await sendEmailInvite(viewer, email, { momentId }));
  return results;
}

/**
 * Sends invites added while editing an existing Moment, skipping addresses already invited on it.
 */
export async function sendAdditionalMomentInvites(
  viewer: Viewer,
  momentId: string,
  rawEmails: readonly string[],
): Promise<InviteOutcome[]> {
  const emails = [
    ...new Set(
      rawEmails
        .map((e) => (typeof e === "string" ? e.trim().toLowerCase() : ""))
        .filter(Boolean),
    ),
  ];
  if (emails.length === 0) return [];

  const existing = await listMomentInvites(viewer.id, momentId);
  const alreadyInvited = new Set(existing.map((i) => i.email.toLowerCase()));
  const results: InviteOutcome[] = [];
  for (const email of emails) {
    if (alreadyInvited.has(email)) continue;
    results.push(await sendEmailInvite(viewer, email, { momentId }));
  }
  return results;
}
