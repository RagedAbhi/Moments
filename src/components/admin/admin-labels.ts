import type { AdminEventKind } from "@/lib/data/admin-rules";

// Spec 0022 AC-7. Plain words for each event kind.
export const EVENT_WORDS: Record<AdminEventKind, string> = {
  password_ok: "Password right",
  password_wrong: "Password wrong",
  locked: "Locked",
  code_sent: "Code sent",
  code_failed: "Code could not be sent",
  code_wrong: "Code wrong",
  code_ok: "Code right",
  sign_in: "Signed in",
  sign_out: "Signed out",
  idle_end: "Ended after 30 minutes idle",
  device_trusted: "Device remembered",
  device_used: "Remembered device used",
  device_forgotten: "Device forgotten",
  admin_created: "Admin created",
  password_changed: "Password changed",
  admin_unlocked: "Locks cleared",
};

/** A query value as one string (a repeated key takes the first). */
export const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/** `YYYY-MM-DD HH:mm UTC` */
export const utc = (date: Date) =>
  `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
