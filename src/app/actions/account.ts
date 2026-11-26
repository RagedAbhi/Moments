"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { deleteAccount, restoreAccount } from "@/lib/data/account-deletion";
import { isDataError } from "@/lib/data/errors";
import type { FormState } from "@/lib/form-state";
import { clientIp } from "@/lib/ip";
import { MESSAGES } from "@/lib/messages";
import { clearRestoreCookie, readRestoreCookie } from "@/lib/restore-session";
import { createSession, destroySession, verifySession } from "@/lib/session";

// Spec 0021 AC-6, AC-7. Passwords and the restore cookie are never logged or sent back.

/** Delete my account. Needs the current password. Ends every session, this one too, and leaves for the welcome page. */
export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const password = formData.get("password");
  const ip = clientIp(await headers());

  try {
    await deleteAccount(viewer.id, { password: typeof password === "string" ? password : "", ip });
  } catch (error) {
    if (isDataError(error, "WRONG_PASSWORD")) return { errors: { password: MESSAGES.wrongCurrentPassword } };
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled };
    // Spec 0023: no audit line, no delete.
    if (isDataError(error, "AUDIT_FAILED")) return { message: MESSAGES.auditFailed };
    throw error;
  }
  console.info(`[account] deleted user=${viewer.id}`);
  await destroySession();
  redirect("/welcome");
}

/** Restore my account. The short restore cookie says which account; it works once, and then the person is signed in. */
export async function restoreAccountAction(): Promise<FormState> {
  const userId = await readRestoreCookie();
  if (!userId) redirect("/sign-in");

  let restored;
  try {
    restored = await restoreAccount(userId);
  } catch (error) {
    if (isDataError(error, "TOKEN_EXPIRED") || isDataError(error, "NOT_FOUND") || isDataError(error, "NOT_RESTORABLE")) {
      await clearRestoreCookie();
      return { message: MESSAGES.restoreGone };
    }
    throw error;
  }
  await clearRestoreCookie();
  await createSession(restored.id, restored.sessionVersion);
  console.info(`[account] restored user=${restored.id}`);
  redirect("/");
}
