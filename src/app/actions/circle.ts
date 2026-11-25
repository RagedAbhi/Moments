"use server";

import { revalidatePath } from "next/cache";
import { isDataError } from "@/lib/data/errors";
import { findUserByUsername, friendStatusWith, requestFriend, respondFriend, unfriend } from "@/lib/data/friends";
import { resendEmailInvite, sendEmailInvite, type InviteOutcome } from "@/lib/data/invite-mail";
import { cancelInvite, checkInviteEmail, createInvite, findConfirmedUserIdByEmail } from "@/lib/data/invites";
import { THROTTLE } from "@/lib/data/rules";
import { consumeRate, lookupKey, requestKey } from "@/lib/data/throttle";
import { inviteLink } from "@/lib/email";
import type { FormState } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";
import { verifySession } from "@/lib/session";

// Circle screens (spec 0005). Every action takes the viewer from the session, never from the form.
// Another person id is only ever a target that the data layer checks.

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

/** Log the kind of event only, with user ids. Never a username typed into the lookup, a token or a link. */
function logCircle(event: string, userId: string, otherUserId?: string) {
  console.info(`[circle] ${event} user=${userId}${otherUserId ? ` other=${otherUserId}` : ""}`);
}

/** The nav badge lives in the layout, so every change refreshes the whole tree. */
const refresh = () => revalidatePath("/", "layout");

const stale = (): FormState => ({ message: MESSAGES.stale, stale: true });

export async function lookupPersonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const username = text(formData, "username");
  const values = { username };

  // Counts first, before any other work, and nothing is refunded: bad names count too (AC-2).
  try {
    await consumeRate(lookupKey(viewer.id), THROTTLE.lookupsMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.lookupThrottled, values };
    throw error;
  }

  let person;
  try {
    person = await findUserByUsername(viewer.id, username);
  } catch (error) {
    // One wording for a name that does not exist and a name that cannot exist.
    if (isDataError(error, "NOT_FOUND")) return { message: MESSAGES.lookupNotFound, values };
    throw error;
  }

  if (person.id === viewer.id) return { person, status: "self", values };
  const status = await friendStatusWith(viewer.id, person.id);
  return { ok: true, person, status, values };
}

export async function sendRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const personId = text(formData, "personId");

  try {
    await consumeRate(requestKey(viewer.id), THROTTLE.friendRequestsMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.requestThrottled };
    throw error;
  }

  try {
    const result = await requestFriend(viewer.id, personId);
    refresh();
    if (result === "accepted") {
      logCircle("request_crossed_accepted", viewer.id, personId);
      return { ok: true, status: "accepted", message: MESSAGES.nowFriends };
    }
    logCircle("request_sent", viewer.id, personId);
    return { ok: true, status: "sent", message: MESSAGES.requestSent };
  } catch (error) {
    if (isDataError(error, "ALREADY_FRIENDS")) return { ok: true, status: "accepted", message: MESSAGES.alreadyFriends };
    if (isDataError(error, "NOT_FOUND")) return { message: MESSAGES.lookupNotFound };
    throw error;
  }
}

export async function respondRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const personId = text(formData, "personId");
  const accept = text(formData, "accept") === "true";

  try {
    await respondFriend(viewer.id, personId, accept);
  } catch (error) {
    if (isDataError(error, "NO_SUCH_REQUEST")) return stale();
    throw error;
  }
  logCircle(accept ? "request_accepted" : "request_declined", viewer.id, personId);
  refresh();
  return accept
    ? { ok: true, status: "accepted", message: MESSAGES.requestAccepted }
    : { ok: true, status: "none", message: MESSAGES.requestDeclined };
}

export async function cancelRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const personId = text(formData, "personId");

  try {
    await unfriend(viewer.id, personId);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return stale();
    throw error;
  }
  logCircle("request_cancelled", viewer.id, personId);
  refresh();
  return { ok: true, status: "none", message: MESSAGES.requestCancelled };
}

export async function unfriendAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const personId = text(formData, "personId");

  try {
    await unfriend(viewer.id, personId);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return stale();
    throw error;
  }
  logCircle("unfriended", viewer.id, personId);
  refresh();
  return { ok: true, status: "none", message: MESSAGES.unfriended };
}

export async function createInviteAction(): Promise<FormState> {
  const viewer = await verifySession();
  try {
    const { token, expiresAt } = await createInvite(viewer.id);
    logCircle("invite_created", viewer.id);
    refresh();
    // The link goes back once, to this form only. It is not kept anywhere else.
    return { ok: true, link: inviteLink(token), expiresAt: expiresAt.toISOString(), message: MESSAGES.inviteCreated };
  } catch (error) {
    if (isDataError(error, "INVITE_LIMIT")) return { message: MESSAGES.inviteLimit };
    throw error;
  }
}

export async function cancelInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const inviteId = text(formData, "inviteId");

  try {
    await cancelInvite(viewer.id, inviteId);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return stale();
    throw error;
  }
  logCircle("invite_cancelled", viewer.id);
  refresh();
  return { ok: true, message: MESSAGES.inviteCancelledByYou };
}

// ---------------------------------------------------------------------------------------------
// Invites sent by email (spec 0020). Never log an address, a token or a link: the event kind and user ids only.
// ---------------------------------------------------------------------------------------------

/** What each outcome of sending an invite shows on the form. */
function inviteState(outcome: InviteOutcome): FormState {
  const values = { email: outcome.email };
  switch (outcome.status) {
    case "sent":
      return { ok: true, message: `Invite sent to ${outcome.email}.`, sentTo: outcome.email, expiresAt: outcome.expiresAt || undefined };
    case "exists":
      return { message: MESSAGES.inviteEmailExists, hasAccount: true, values };
    case "invalid":
      return { message: MESSAGES.inviteEmailInvalid, errors: { email: MESSAGES.inviteEmailInvalid }, values };
    case "already_sent":
      return { message: MESSAGES.inviteEmailAlreadySent, values };
    case "limit":
      return { message: MESSAGES.inviteEmailLimit, values };
    case "throttled":
      return { message: MESSAGES.inviteEmailThrottled, values };
    case "moment_full":
      return { message: MESSAGES.inviteEmailMomentFull, values };
    case "failed":
      return { message: MESSAGES.inviteEmailFailed, values };
  }
}

/** AC-1 to AC-3. From Circle search or Settings: no Moment, so the first email. */
export async function sendInviteEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const outcome = await sendEmailInvite(viewer, text(formData, "email"));
  logCircle(`invite_email_${outcome.status}`, viewer.id);
  if (outcome.status === "sent") refresh();
  return inviteState(outcome);
}

/** AC-10. The "Add as friend" button after "They already have an account". The person is found by the address, on the server. */
export async function addFriendByEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  try {
    await consumeRate(requestKey(viewer.id), THROTTLE.friendRequestsMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.requestThrottled };
    throw error;
  }

  const personId = await findConfirmedUserIdByEmail(text(formData, "email"));
  if (!personId) return { message: MESSAGES.lookupNotFound };
  try {
    const result = await requestFriend(viewer.id, personId);
    refresh();
    logCircle(result === "accepted" ? "request_crossed_accepted" : "request_sent", viewer.id);
    return result === "accepted"
      ? { ok: true, status: "accepted", message: MESSAGES.nowFriends }
      : { ok: true, status: "sent", message: MESSAGES.requestSent };
  } catch (error) {
    if (isDataError(error, "ALREADY_FRIENDS")) return { ok: true, status: "accepted", message: MESSAGES.alreadyFriends };
    // Asking yourself, or a person who cannot be found: say what the lookup says, without naming anyone.
    if (isDataError(error, "NOT_FOUND")) return { message: MESSAGES.lookupNotFound };
    throw error;
  }
}

/** AC-14, AC-12. Resend from the Settings list, and Try again after a failed send at Share. Makes a new invite. */
export async function resendInviteEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  try {
    const outcome = await resendEmailInvite(viewer, text(formData, "inviteId"));
    logCircle(`invite_email_resend_${outcome.status}`, viewer.id);
    refresh();
    return inviteState(outcome);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return stale();
    throw error;
  }
}

export type InviteCheckResult = { email: string; state: "ok" | "exists" | "sent_today" | "invalid" | "throttled" };

/** AC-4. The New Moment picker asks before it adds an invitee chip. Sends nothing and makes no invite. */
export async function checkInviteEmailAction(email: string): Promise<InviteCheckResult> {
  const viewer = await verifySession();
  const typed = typeof email === "string" ? email.trim().toLowerCase() : "";
  try {
    const { email: clean, state } = await checkInviteEmail(viewer.id, typed);
    return { email: clean, state };
  } catch (error) {
    if (isDataError(error, "INVALID_EMAIL")) return { email: typed, state: "invalid" };
    if (isDataError(error, "THROTTLED")) return { email: typed, state: "throttled" };
    throw error;
  }
}
