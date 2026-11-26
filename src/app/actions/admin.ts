"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  adminCtx,
  assertGate,
  clearAdminSessionCookie,
  clearStepCookie,
  readAdminCookie,
  setAdminSessionCookie,
  setDeviceCookie,
  setStepCookie,
  verifyAdmin,
} from "@/lib/admin-session";
import {
  ADMIN_COOKIE,
  ADMIN_DEVICE_COOKIE,
  ADMIN_STEP_COOKIE,
} from "@/lib/admin-gate";
import { runAuditCheck } from "@/lib/data/audit";
import {
  endAdminSession,
  finishAdminSignIn,
  forgetAdminDevice,
  startAdminSignIn,
} from "@/lib/data/admin-auth";
import { isDataError } from "@/lib/data/errors";
import type { FormState } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";

// Spec 0022 AC-3 to AC-7, AC-10. Every action first checks that the proxy let the request through the right way, and
// answers like an unknown address when it did not. Passwords, codes and tokens are never logged or sent back.

const text = (value: FormDataEntryValue | null) =>
  typeof value === "string" ? value : "";

/** The password step. Signs in on a remembered device, otherwise sends a code and shows the code form. */
export async function adminPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertGate();
  // A stale step cookie is dropped here (a page cannot clear a cookie while it renders).
  await clearStepCookie();
  let result;
  try {
    result = await startAdminSignIn({
      username: text(formData.get("username")),
      password: text(formData.get("password")),
      ctx: await adminCtx(),
      deviceToken: await readAdminCookie(ADMIN_DEVICE_COOKIE),
    });
  } catch (error) {
    if (isDataError(error, "INVALID_CREDENTIALS"))
      return {
        message: MESSAGES.wrongCredentials,
        values: { username: text(formData.get("username")) },
      };
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled };
    if (isDataError(error, "INVITE_MAIL_FAILED"))
      return { message: MESSAGES.adminMailFailed };
    throw error;
  }
  if (result.step === "signed_in") {
    await setAdminSessionCookie(result.sessionToken);
    redirect("/admin");
  }
  await setStepCookie(result.challenge);
  redirect("/admin");
}

/** The code step. The challenge cookie says which code this is. */
export async function adminCodeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertGate();
  const challenge = await readAdminCookie(ADMIN_STEP_COOKIE);
  if (!challenge) redirect("/admin");
  try {
    const result = await finishAdminSignIn({
      challenge,
      code: text(formData.get("code")),
      remember: formData.get("remember") === "on",
      ctx: await adminCtx(),
    });
    await clearStepCookie();
    if (result.deviceToken) await setDeviceCookie(result.deviceToken);
    await setAdminSessionCookie(result.sessionToken);
  } catch (error) {
    if (isDataError(error, "INVALID_CREDENTIALS"))
      return { message: MESSAGES.adminWrongCode };
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.throttled };
    if (
      isDataError(error, "TOKEN_EXPIRED") ||
      isDataError(error, "TOKEN_INVALID")
    ) {
      await clearStepCookie();
      return { message: MESSAGES.adminCodeGone, stale: true };
    }
    throw error;
  }
  redirect("/admin");
}

/** "Start again" on the code step. */
export async function adminRestartAction(): Promise<void> {
  await assertGate();
  await clearStepCookie();
  redirect("/admin");
}

export async function adminSignOutAction(): Promise<void> {
  await assertGate();
  await verifyAdmin();
  await endAdminSession(await readAdminCookie(ADMIN_COOKIE), await adminCtx());
  await clearAdminSessionCookie();
  // The page shows the sign in form at once: refresh it (the cookie change alone is not enough on a cached view).
  revalidatePath("/admin");
  redirect("/admin");
}

export async function adminForgetDeviceAction(
  formData: FormData,
): Promise<void> {
  await assertGate();
  const actor = await verifyAdmin();
  try {
    await forgetAdminDevice(
      actor.id,
      text(formData.get("deviceId")),
      await adminCtx(),
    );
  } catch (error) {
    if (!isDataError(error, "NOT_FOUND")) throw error;
  }
  revalidatePath("/admin");
}

/** Spec 0023 AC-13. Walks the whole chain and writes an `audit.checked` line with the result. */
export async function auditCheckAction(): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  try {
    const result = await runAuditCheck(actor);
    revalidatePath("/admin/audit");
    if (result.ok) {
      const head = result.head ? `${result.head.seq}, ${result.head.hash}` : "none";
      return { ok: true, message: `The chain is intact. ${result.checked} lines checked. Head ${head}.` };
    }
    return { ok: false, message: `The chain is broken at line ${result.at} (${result.why}).` };
  } catch (error) {
    if (isDataError(error, "AUDIT_FAILED")) return { message: MESSAGES.auditFailed };
    throw error;
  }
}
