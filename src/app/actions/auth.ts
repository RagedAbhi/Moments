"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  changePassword,
  changePendingEmail,
  discardToken,
  requestReset,
  resendVerification,
  resetPassword,
  setEmail,
  startVerification,
  verifyEmail,
} from "@/lib/data/account";
import { bumpSessionVersion, releaseSignup, reserveSignup } from "@/lib/data/auth-flows";
import { isDataError, type DataError } from "@/lib/data/errors";
import {
  isValidDisplayName,
  isValidEmail,
  isValidPassword,
  isValidUsername,
  maskEmail,
  normalizeEmail,
  normalizeUsername,
} from "@/lib/data/rules";
import { recordAuditBestEffort } from "@/lib/data/audit";
import { isValidFullName } from "@/lib/data/username";
import { checkCredentials, createUser, verifyLogin } from "@/lib/data/users";
import { EmailSendError, sendResetEmail, sendVerifyEmail } from "@/lib/email";
import type { FormState } from "@/lib/form-state";
import { clientIp } from "@/lib/ip";
import { MESSAGES, type LinkReason } from "@/lib/messages";
import { safeNextPath } from "@/lib/next-path";
import { setRestoreCookie } from "@/lib/restore-session";
import { createSession, destroySession, getCurrentUser, verifySession } from "@/lib/session";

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
  const fullName = text(formData, "fullName");
  const displayName = text(formData, "displayName");
  const email = normalizeEmail(text(formData, "email"));
  const password = text(formData, "password");
  const invite = text(formData, "invite") || undefined;
  const values = { fullName, displayName, email: text(formData, "email") };

  const errors: Record<string, string> = {};
  if (!isValidFullName(fullName)) errors.fullName = MESSAGES.fullNameInvalid;
  if (!isValidDisplayName(displayName)) errors.displayName = MESSAGES.displayNameInvalid;
  if (!isValidEmail(email)) errors.email = MESSAGES.emailInvalid;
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
    created = await createUser({ fullName, displayName, password, email, inviteToken: invite });
  } catch (error) {
    await releaseSignup(reservation); // a failed sign up does not burn the limit
    if (isDataError(error, "USERNAME_UNAVAILABLE")) return { message: MESSAGES.usernameUnavailable, values };
    if (isDataError(error, "INVALID_FULL_NAME")) return { errors: { fullName: MESSAGES.fullNameInvalid }, values };
    if (isDataError(error, "EMAIL_TAKEN")) return { errors: { email: MESSAGES.emailTaken }, values };
    if (isDataError(error)) {
      const message = inviteMessage(error);
      if (message) return { message, values };
    }
    throw error;
  }

  // Spec 0017 AC-2: the account is pending. No session until the email is confirmed.
  logAuth("sign_up", created.id);
  try {
    const { token, address } = await startVerification(created.id);
    try {
      await sendVerifyEmail(address, token);
    } catch (error) {
      await discardToken(token); // no usable link is left behind (AC-8)
      return pendingAfterSendFailure(error, created.username, address);
    }
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { pending: { username: created.username, maskedEmail: maskEmail(email) }, message: MESSAGES.throttled };
    throw error;
  }
  return { ok: true, sentTo: email, username: created.username, message: MESSAGES.checkYourEmail };
}

/** Spec 0017 AC-8: the account exists, so show the pending panel (resend, change address) instead of a plain error. */
function pendingAfterSendFailure(error: unknown, username: string, address: string): FormState {
  const noDomain = error instanceof EmailSendError && error.reason === "NO_DOMAIN";
  return {
    pending: { username, maskedEmail: maskEmail(address) },
    message: noDomain ? MESSAGES.noSendingDomain : MESSAGES.emailSendFailed,
  };
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const identifier = text(formData, "identifier") || text(formData, "username");
  const password = text(formData, "password");
  const next = safeNextPath(text(formData, "next"));
  const requestHeaders = await headers();
  const ip = clientIp(requestHeaders);
  const userAgent = (requestHeaders.get("user-agent") ?? "").slice(0, 200);

  let user;
  try {
    user = await verifyLogin({ identifier, password, ip, userAgent });
  } catch (error) {
    if (isDataError(error, "THROTTLED")) {
      logAuth("sign_in_throttled");
      return { message: MESSAGES.throttled, values: { identifier } };
    }
    if (isDataError(error, "INVALID_CREDENTIALS")) {
      logAuth("sign_in_failed");
      return { message: MESSAGES.wrongCredentials, values: { identifier } };
    }
    throw error;
  }

  if (user.deletedRestorable) {
    // Spec 0021 AC-7: right password for an account deleted within the undo window. No session; the restore page asks.
    await setRestoreCookie(user.id);
    logAuth("sign_in_deleted_account", user.id);
    redirect("/restore-account");
  }

  if (user.pending) {
    // Spec 0017 AC-4: right password, email not confirmed. No session, and not counted as a failure.
    return { pending: { username: user.username, maskedEmail: user.maskedEmail }, values: { identifier } };
  }

  await createSession(user.id, user.sessionVersion);
  logAuth("sign_in", user.id);
  // Spec 0023 AC-8. Best effort: a log problem never stops a sign in.
  await recordAuditBestEffort({
    actor: { kind: "user", id: user.id },
    kind: "user.sign_in",
    target: { kind: "session" },
    subjectIds: [user.id],
    ip,
    userAgent,
  });
  redirect(next);
}

export async function signOut(): Promise<void> {
  // Spec 0023 AC-8. Read who is signing out before the session goes, and write the line before the redirect.
  const current = await getCurrentUser();
  await destroySession();
  if (current) {
    const requestHeaders = await headers();
    await recordAuditBestEffort({
      actor: { kind: "user", id: current.id },
      kind: "user.sign_out",
      target: { kind: "session" },
      subjectIds: [current.id],
      ip: clientIp(requestHeaders),
      userAgent: (requestHeaders.get("user-agent") ?? "").slice(0, 200),
    });
  }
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

  revalidatePath("/settings/email");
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
  let firstConfirmation = false;
  try {
    const result = await verifyEmail(token);
    firstConfirmation = result.firstConfirmation;
    logAuth("email_verified", result.userId);
  } catch (error) {
    if (isDataError(error, "EMAIL_TAKEN")) return { message: MESSAGES.emailTakenAtConfirm };
    const reason = linkReasonFor(error);
    if (reason) return { linkReason: reason };
    throw error;
  }
  // Spec 0017 AC-5: the link proves the mailbox, not the password, so it does not sign anyone in.
  if (firstConfirmation) redirect("/sign-in?verified=1");
  return { ok: true };
}

// ---- Pending accounts: a new link, or a different address (spec 0017) ---------------------------

/** AC-6. Same reply whatever happens, so the form never reveals which accounts exist or are pending. */
export async function resendVerificationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = text(formData, "username");
  const ip = clientIp(await headers());
  const reply: FormState = { ok: true, message: MESSAGES.verifyResendReply };

  try {
    const request = await resendVerification({ username, ip });
    if (request) {
      logAuth("verification_resent", request.userId);
      try {
        await sendVerifyEmail(request.address, request.token);
      } catch (error) {
        await discardToken(request.token);
        if (error instanceof EmailSendError && error.reason === "NO_DOMAIN") return { message: MESSAGES.noSendingDomain };
        return { message: MESSAGES.emailSendFailed };
      }
    }
  } catch (error) {
    if (!isDataError(error, "THROTTLED")) console.error("[auth] resend failed");
  }
  return reply;
}

/** AC-7. Needs the password, so a stranger cannot redirect someone else's pending account. */
export async function changePendingEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = text(formData, "username");
  const password = text(formData, "password");
  const address = normalizeEmail(text(formData, "address"));
  const ip = clientIp(await headers());
  const values = { address: text(formData, "address") };

  if (!isValidEmail(address)) return { errors: { address: MESSAGES.emailInvalid }, values };

  let account;
  try {
    account = await checkCredentials({ identifier: username, password, ip });
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled, values };
    if (isDataError(error, "INVALID_CREDENTIALS")) return { message: MESSAGES.wrongCredentials, values };
    throw error;
  }
  if (account.deletedRestorable) return { message: MESSAGES.wrongCredentials, values };
  if (!account.pending) return { message: MESSAGES.alreadyConfirmed, values };

  let result;
  try {
    result = await changePendingEmail(account.id, { address, ip });
  } catch (error) {
    if (isDataError(error, "INVALID_EMAIL")) return { errors: { address: MESSAGES.emailInvalid }, values };
    if (isDataError(error, "EMAIL_TAKEN")) return { errors: { address: MESSAGES.emailTaken }, values };
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled, values };
    throw error;
  }

  try {
    await sendVerifyEmail(result.address, result.token);
  } catch (error) {
    await discardToken(result.token);
    const noDomain = error instanceof EmailSendError && error.reason === "NO_DOMAIN";
    return { message: noDomain ? MESSAGES.noSendingDomain : MESSAGES.emailSendFailed, values };
  }
  logAuth("pending_email_changed", account.id);
  return { ok: true, sentTo: result.address, message: MESSAGES.checkYourEmail };
}
