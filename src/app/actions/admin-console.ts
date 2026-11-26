"use server";

import { revalidatePath } from "next/cache";
import { assertGate, verifyAdmin } from "@/lib/admin-session";
import { adminDelete, adminRestore } from "@/lib/data/admin-console";
import { isDataError } from "@/lib/data/errors";
import type { FormState } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";

// Spec 0024 AC-10, AC-11, AC-14. The only two changes the console can make. The admin is read from the session, never
// from the form. The note and reason type are checked again in the data layer. Nothing here edits content (AC-13).

const text = (value: FormDataEntryValue | null) =>
  typeof value === "string" ? value : "";

const pageOf = (kind: string, id: string) =>
  `/admin/${kind === "echo" ? "echoes" : "moments"}/${id}`;

export async function adminDeleteItemAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const kind = text(formData.get("kind")) === "echo" ? "echo" : "moment";
  const id = text(formData.get("id"));
  const values = {
    reasonType: text(formData.get("reasonType")),
    note: text(formData.get("note")),
  };
  try {
    await adminDelete(actor, kind, id, values.reasonType, values.note);
  } catch (error) {
    if (isDataError(error, "ALREADY_DELETED")) {
      revalidatePath(pageOf(kind, id));
      return { message: MESSAGES.adminAlreadyDeleted, stale: true };
    }
    if (isDataError(error, "INVALID_INPUT"))
      return { message: MESSAGES.adminNeedReason, values };
    if (isDataError(error, "NOT_FOUND"))
      return { message: MESSAGES.adminGone, values };
    if (isDataError(error, "AUDIT_FAILED"))
      return { message: MESSAGES.auditFailed, values };
    throw error;
  }
  revalidatePath(pageOf(kind, id));
  revalidatePath("/admin");
  return { ok: true, message: MESSAGES.adminDeleted, stale: true };
}

export async function adminRestoreItemAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const kind = text(formData.get("kind")) === "echo" ? "echo" : "moment";
  const id = text(formData.get("id"));
  const values = { note: text(formData.get("note")) };
  try {
    await adminRestore(actor, text(formData.get("archiveId")), values.note);
  } catch (error) {
    if (isDataError(error, "INVALID_INPUT"))
      return { message: MESSAGES.adminNeedNote, values };
    if (isDataError(error, "NOT_RESTORABLE")) {
      revalidatePath(pageOf(kind, id));
      // The data layer message says why (author account deleted, Moment not live, already restored).
      return {
        message:
          error.message === "NOT_RESTORABLE"
            ? MESSAGES.adminAlreadyRestored
            : error.message,
        values,
      };
    }
    if (isDataError(error, "NOT_FOUND"))
      return { message: MESSAGES.adminGone, values };
    if (isDataError(error, "AUDIT_FAILED"))
      return { message: MESSAGES.auditFailed, values };
    throw error;
  }
  revalidatePath(pageOf(kind, id));
  revalidatePath("/admin");
  return { ok: true, message: MESSAGES.adminRestored, stale: true };
}
