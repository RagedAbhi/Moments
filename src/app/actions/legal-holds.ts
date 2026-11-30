"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertGate, verifyAdmin } from "@/lib/admin-session";
import { isDataError } from "@/lib/data/errors";
import { exportItem, exportRequest } from "@/lib/data/hold-export";
import { isHoldTargetKind } from "@/lib/data/hold-rules";
import {
  addRequestNote,
  closeRequest,
  extendAccount,
  extendItem,
  placeHold,
  recordRequest,
  releaseHold,
} from "@/lib/data/legal-holds";
import type { FormState } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";

// Spec 0025 AC-1 to AC-3, AC-6, AC-8, AC-9, AC-13, AC-16. Every action starts with the gate and the admin session; the
// admin is read from the session, never from the form. Bad input, a double press and a missing target give a short
// notice and change nothing. Nothing here logs typed text.

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

/** Turns a data error into the words for the form, or rethrows what it does not know. */
function failure(error: unknown, values?: Record<string, string>): FormState {
  if (isDataError(error)) {
    switch (error.code) {
      case "INVALID_INPUT":
        return { message: error.message === "FUTURE_DAY" ? MESSAGES.holdBadDay : MESSAGES.holdBadInput, values };
      case "INVALID_DATE":
        return { message: MESSAGES.holdBadDate, values };
      case "NOT_FOUND":
        return { message: MESSAGES.holdNotFound, values };
      case "ALREADY_DONE":
        return { message: error.message === "REQUEST_CLOSED" ? MESSAGES.holdRequestClosed : MESSAGES.holdAlreadyDone, values, stale: true };
      case "HOLDS_ACTIVE":
        return { message: MESSAGES.holdHoldsActive, values };
      case "BEING_ERASED":
        return { message: MESSAGES.holdBeingErased, values, stale: true };
      case "LIMIT_REACHED":
        return { message: MESSAGES.holdLimit, values };
      case "AUDIT_FAILED":
        return { message: MESSAGES.auditFailed, values };
      default:
        break;
    }
  }
  throw error;
}

function refresh(requestId?: string, itemPath?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/requests");
  if (requestId) revalidatePath(`/admin/requests/${requestId}`);
  if (itemPath) revalidatePath(itemPath);
}

/** The page an item lives on, from the kind and the id the form sent (a username is not an id, so an account has none). */
const itemPath = (kind: string, id: string) =>
  kind === "echo" ? `/admin/echoes/${id}` : kind === "moment" ? `/admin/moments/${id}` : kind === "account" ? `/admin/people/${id}` : undefined;

export async function recordRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const values = {
    reference: text(formData.get("reference")),
    authority: text(formData.get("authority")),
    receivedOn: text(formData.get("receivedOn")),
    summary: text(formData.get("summary")),
  };
  let id: string;
  try {
    ({ id } = await recordRequest(actor, values));
  } catch (error) {
    return failure(error, values);
  }
  refresh();
  redirect(`/admin/requests/${id}`);
}

export async function addRequestNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const requestId = text(formData.get("requestId"));
  try {
    await addRequestNote(actor, requestId, text(formData.get("text")));
  } catch (error) {
    return failure(error, { text: text(formData.get("text")) });
  }
  refresh(requestId);
  return { ok: true, message: MESSAGES.holdNoted, stale: true };
}

export async function closeRequestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const requestId = text(formData.get("requestId"));
  try {
    await closeRequest(actor, requestId, text(formData.get("note")));
  } catch (error) {
    return failure(error, { note: text(formData.get("note")) });
  }
  refresh(requestId);
  return { ok: true, message: MESSAGES.holdClosed, stale: true };
}

export async function placeHoldAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const requestId = text(formData.get("requestId"));
  const targetKind = text(formData.get("targetKind"));
  const target = text(formData.get("target"));
  const values = { target, reason: text(formData.get("reason")) };
  try {
    await placeHold(actor, { requestId, targetKind: isHoldTargetKind(targetKind) ? targetKind : "", target, reason: values.reason });
  } catch (error) {
    return failure(error, values);
  }
  // The item page is addressed by its own id. For an account the target is a username, so the form sends the id as `pageId`.
  refresh(requestId, itemPath(targetKind, text(formData.get("pageId")) || target));
  return { ok: true, message: MESSAGES.holdPlaced, stale: true };
}

export async function releaseHoldAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const requestId = text(formData.get("requestId"));
  try {
    await releaseHold(actor, text(formData.get("holdId")), text(formData.get("reason")));
  } catch (error) {
    return failure(error, { reason: text(formData.get("reason")) });
  }
  refresh(requestId, itemPath(text(formData.get("targetKind")), text(formData.get("pageId"))));
  return { ok: true, message: MESSAGES.holdReleased, stale: true };
}

export async function extendPurgeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertGate();
  const actor = await verifyAdmin();
  const kind = text(formData.get("targetKind"));
  const id = text(formData.get("targetId"));
  const values = { day: text(formData.get("day")), note: text(formData.get("note")) };
  try {
    if (kind === "account") await extendAccount(actor, id, values.day, values.note);
    else if (kind === "moment" || kind === "echo") await extendItem(actor, kind, id, values.day, values.note);
    else return { message: MESSAGES.holdNotFound, values };
  } catch (error) {
    return failure(error, values);
  }
  refresh(undefined, itemPath(kind, id));
  return { ok: true, message: MESSAGES.holdExtended, stale: true };
}

// -- Exports (AC-12) ---------------------------------------------------------------------------------------------------
// A Server Action, not a route: the gate and the admin session run exactly as for every other change, a prefetch can
// never write an audit line, and the fingerprint comes back to the page. Nothing is stored on the server.

export type ExportActionResult =
  | { ok: true; filename: string; json: string; sha256: string; bytes: number }
  | { ok: false; message: string };

function exportFailure(error: unknown): ExportActionResult {
  if (isDataError(error)) {
    if (error.code === "NOT_FOUND") return { ok: false, message: MESSAGES.holdNotFound };
    if (error.code === "TOO_LARGE") return { ok: false, message: MESSAGES.holdTooLarge };
    if (error.code === "AUDIT_FAILED") return { ok: false, message: MESSAGES.auditFailed };
  }
  throw error;
}

export async function exportItemAction(kind: string, targetId: string): Promise<ExportActionResult> {
  await assertGate();
  const actor = await verifyAdmin();
  try {
    return { ok: true, ...(await exportItem(actor, kind, String(targetId))) };
  } catch (error) {
    return exportFailure(error);
  }
}

export async function exportRequestAction(requestId: string): Promise<ExportActionResult> {
  await assertGate();
  const actor = await verifyAdmin();
  try {
    return { ok: true, ...(await exportRequest(actor, String(requestId))) };
  } catch (error) {
    return exportFailure(error);
  }
}
