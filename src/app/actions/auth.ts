"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { changePassword, discardToken, requestReset, resetPassword, setEmail, verifyEmail } from "@/lib/data/account";
import { bumpSessionVersion, createFriendReset, dismissResetNotice, releaseSignup, reserveSignup } from "@/lib/data/auth-flows";
import { isDataError, type DataError } from "@/lib/data/errors";
import { isValidDisplayName, isValidPassword, isValidUsername, normalizeUsername } from "@/lib/data/rules";
import { createUser, verifyLogin } from "@/lib/data/users";
import { EmailSendError, resetLink, sendResetEmail, sendVerifyEmail } from "@/lib/email";
import type { FormState } from "@/lib/form-state";
import { clientIp } from "@/lib/ip";
import { MESSAGES, type LinkReason } from "@/lib/messages";
import { safeNextPath } from "@/lib/next-path";
import { createSession, destroySession, verifySession } from "@/lib/session";

// Every auth form posts to one of these. Passwords and tokens are never logged or sent back (spec 0003).

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

/** Log the kind of event only, with a user id when known. */
function logAuth(event: string, userId?: string, otherUserId?: string) {
  console.info(`[auth] ${event}${userId ? ` user=${userId}` : ""}${otherUserId ? ` other=${otherUserId}` : ""}`);
}

function linkReasonFor(error: unknown): LinkReason | null {
  if (isDataError(error, "TOKEN_EXPIRED")) return "expired";
  if (isDataError(error, "TOKEN_INVALID")) return "invalid";
  return null;
}

function inviteMessage(error: DataError): string | null {
  switch (error.code) {
    case "INVITE_USED":
      return MESSAGES.inviteUsed;
    case "INVITE_CANCELLED":
      return MESSAGES.inviteCancelled;
    case "INVITE_EXPIRED":
      return MESSAGES.inviteExpired;
    case "INVITE_INVALID":
      return MESSAGES.inviteInvalid;
    default:
      return null;
  }
}

// ---- Sign up, sign in, sign out ----------------------------------------------------------------

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = normalizeUsername(text(formData, "username"));
  const displayName = text(formData, "displayName");
  const password = text(formData, "password");
  const invite = text(formData, "invite") || undefined;
  const values = { username: text(formData, "username"), displayName };

  const errors: Record<string, string> = {};
  if (!isValidUsername(username)) errors.username = MESSAGES.usernameInvalid;
  if (!isValidDisplayName(displayName)) errors.displayName = MESSAGES.displayNameInvalid;
  if (!isValidPassword(password)) errors.password = MESSAGES.passwordInvalid;
  if (Object.keys(errors).length > 0) return { errors, values };

  const ip = clientIp(await headers());
  let reservation: string;
  try {
    reservation = await reserveSignup(ip);
  } catch (error) {
    if (isDataError(error, "TOO_MANY_SIGNUPS")) {
      logAuth("sign_up_throttled");
      return { message: MESSAGES.tooManySignups, values };
    }
    throw error;
  }

  let created;
  try {
    created = await createUser({ username, displayName, password, inviteToken: invite });
  } catch (error) {
    await releaseSignup(reservation); // a failed sign up does not burn the limit
    if (isDataError(error, "USERNAME_TAKEN")) return { errors: { username: MESSAGES.usernameTaken }, values };
    if (isDataError(error)) {
      const message = inviteMessage(error);
      if (message) return { message, values };
    }
    throw error;
  }

  await createSession(created.id, created.sessionVersion);
  logAuth("sign_up", created.id);
  redirect("/");
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = text(formData, "username");
  const password = text(formData, "password");
  const next = safeNextPath(text(formData, "next"));
  const ip = clientIp(await headers());

  let user;
  try {
    user = await verifyLogin({ username, password, ip });
  } catch (error) {
    if (isDataError(error, "THROTTLED")) {
      logAuth("sign_in_throttled");
      return { message: MESSAGES.throttled, values: { username } };
    }
    if (isDataError(error, "INVALID_CREDENTIALS")) {
      logAuth("sign_in_failed");
      return { message: MESSAGES.wrongCredentials, values: { username } };
    }
    throw error;
  }

  await createSession(user.id, user.sessionVersion);
  logAuth("sign_in", user.id);
  redirect(next);
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/sign-in");
}

// ---- Settings: password, other devices, email --------------------------------------------------

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const current = text(formData, "current");
  const next = text(formData, "next");

  if (!isValidPassword(next)) return { errors: { next: MESSAGES.passwordInvalid } };
  try {
    const { sessionVersion } = await changePassword(viewer.id, { current, next });
    await createSession(viewer.id, sessionVersion); // this device stays signed in
    logAuth("password_changed", viewer.id);
    return { ok: true, message: MESSAGES.passwordUpdated };
  } catch (error) {
    if (isDataError(error, "WRONG_PASSWORD")) return { errors: { current: MESSAGES.wrongCurrentPassword } };
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled };
    throw error;
  }
}

export async function signOutOthers(): Promise<FormState> {
  const viewer = await verifySession();
  const { sessionVersion } = await bumpSessionVersion(viewer.id);
  await createSession(viewer.id, sessionVersion);
  logAuth("signed_out_others", viewer.id);
  return { ok: true, message: MESSAGES.signedOutOthers };
}

export async function requestEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const address = text(formData, "address");
  const currentPassword = text(formData, "currentPassword");

  let result;
  try {
    result = await setEmail(viewer.id, { address, currentPassword });
  } catch (error) {
    if (isDataError(error, "INVALID_EMAIL")) return { errors: { address: MESSAGES.emailInvalid }, values: { address } };
    if (isDataError(error, "EMAIL_TAKEN")) return { errors: { address: MESSAGES.emailTaken }, values: { address } };
    if (isDataError(error, "WRONG_PASSWORD")) {
      return { errors: { currentPassword: MESSAGES.wrongCurrentPassword }, values: { address } };
    }
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled, values: { address } };
    throw error;
  }

  try {
    await sendVerifyEmail(result.address, result.token);
  } catch (error) {
    await discardToken(result.token); // no usable link is left behind (AC-15)
    const noDomain = error instanceof EmailSendError && error.reason === "NO_DOMAIN";
    return { message: noDomain ? MESSAGES.noSendingDomain : MESSAGES.emailSendFailed, values: { address } };
  }

  revalidatePath("/settings");
  return { ok: true, message: MESSAGES.verifyMailSent };
}

// ---- Recovery ----------------------------------------------------------------------------------

/** Same reply whatever happens, so the form never reveals who has an account (AC-9). */
export async function requestResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const identifier = text(formData, "identifier");
  const ip = clientIp(await headers());
  const reply: FormState = { ok: true, message: MESSAGES.forgotReply };

  try {
    const request = await requestReset({ identifier, ip });
    if (request) {
      logAuth("reset_requested", request.userId);
      try {
        await sendResetEmail(request.email, request.token);
      } catch {
        await discardToken(request.token);
      }
    }
  } catch (error) {
    if (!isDataError(error, "THROTTLED")) console.error("[auth] reset request failed");
  }
  return reply;
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = text(formData, "token");
  const newPassword = text(formData, "password");

  try {
    const { userId } = await resetPassword({ token, newPassword });
    logAuth("password_reset", userId);
  } catch (error) {
    if (isDataError(error, "INVALID_PASSWORD")) return { errors: { password: MESSAGES.passwordInvalid } };
    const reason = linkReasonFor(error);
    if (reason) return { linkReason: reason };
    throw error;
  }
  await destroySession(); // every device, including this one, signs in again
  redirect("/sign-in?reset=1");
}

export async function verifyEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = text(formData, "token");
  try {
    const { userId } = await verifyEmail(token);
    logAuth("email_verified", userId);
    return { ok: true };
  } catch (error) {
    if (isDataError(error, "EMAIL_TAKEN")) return { message: MESSAGES.emailTaken };
    const reason = linkReasonFor(error);
    if (reason) return { linkReason: reason };
    throw error;
  }
}

// ---- Friend reset and the notice ---------------------------------------------------------------

/** For the Friends feature's "Help them back in" button. The link is shown once. */
export async function createFriendResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const friendId = text(formData, "friendId");
  try {
    const { token } = await createFriendReset(viewer.id, friendId);
    logAuth("friend_reset_created", viewer.id, friendId);
    return { ok: true, link: resetLink(token) };
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled };
    if (isDataError(error, "CANNOT_HELP")) return { message: MESSAGES.couldNotHelp };
    throw error;
  }
}

export async function dismissResetNoticeAction(): Promise<void> {
  const viewer = await verifySession();
  await dismissResetNotice(viewer.id);
  revalidatePath("/");
}
