"use server";

import { revalidatePath } from "next/cache";
import { isDataError } from "@/lib/data/errors";
import { listNotifications, markAllRead, markRead } from "@/lib/data/notifications";
import { MESSAGES } from "@/lib/messages";
import { toNotificationItem, type NotificationItem } from "@/lib/notification-text";
import { getCurrentUser } from "@/lib/session";

// The inbox (spec 0011). The viewer always comes from the session. A signed out person gets data back,
// not a redirect, because the callers are buttons and a tap handler, not pages.

export type NotificationsMoreResult =
  | { status: "ok"; notifications: NotificationItem[]; nextCursor: string | null }
  | { status: "error"; message: string }
  | { status: "signed_out" };

export type MarkResult = { status: "ok"; marked: number } | { status: "error"; message: string } | { status: "signed_out" };

/** The bell lives in the layout, so a change to what is read refreshes the whole tree. */
const refresh = () => revalidatePath("/", "layout");

/** AC-3: the next page. Nothing is refreshed. */
export async function loadNotificationsAction(cursor: string): Promise<NotificationsMoreResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (typeof cursor !== "string" || cursor.length === 0 || cursor.length > 200) {
    return { status: "error", message: MESSAGES.notificationsFailed };
  }
  try {
    const page = await listNotifications(viewer.id, cursor);
    return { status: "ok", notifications: page.notifications.map(toNotificationItem), nextCursor: page.nextCursor };
  } catch (error) {
    if (isDataError(error, "INVALID_CURSOR")) return { status: "error", message: MESSAGES.notificationsFailed };
    // Type only, never ids or content.
    console.error("load notifications failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: MESSAGES.notificationsFailed };
  }
}

/** AC-6: one row tapped. The caller does not wait for this, and ignores a failure. */
export async function markReadAction(id: string): Promise<MarkResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (typeof id !== "string" || id.length === 0 || id.length > 40) {
    return { status: "error", message: MESSAGES.generic };
  }
  try {
    const marked = await markRead(viewer.id, [id]);
    refresh();
    return { status: "ok", marked };
  } catch (error) {
    console.error("mark read failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: MESSAGES.generic };
  }
}

/** AC-7: every unread row of the viewer, loaded or not. */
export async function markAllReadAction(): Promise<MarkResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  try {
    const marked = await markAllRead(viewer.id);
    refresh();
    return { status: "ok", marked };
  } catch (error) {
    console.error("mark all read failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: MESSAGES.markAllFailed };
  }
}
