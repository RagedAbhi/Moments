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

const IST_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** Indian time, like `27 Nov 2026, 11:41 pm IST`. */
export const ist = (date: Date) => `${IST_FORMAT.format(date)} IST`;

/** A short device name from a browser string, like `Chrome on Windows`. */
export function deviceName(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  if (!ua) return "Unknown device";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iPhone"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS/.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  return os ? `${browser} on ${os}` : browser;
}

/** `YYYY-MM-DD HH:mm UTC` */
export const utc = (date: Date) =>
  `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
