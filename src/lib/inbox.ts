import "server-only";
import { listNotifications } from "@/lib/data/notifications";
import { toNotificationItem, type NotificationItem } from "@/lib/notification-text";
import { signedPhotoUrl } from "@/lib/storage";

/** A signed link, or null when signing fails (the row then shows no preview). */
async function sign(key: string): Promise<string | null> {
  try {
    return await signedPhotoUrl(key);
  } catch {
    return null;
  }
}

/**
 * One inbox page as plain items, with each Moment preview signed after the rows were read for this viewer.
 * Nothing is stored. Both the page and the load more action use it.
 */
export async function loadInbox(
  viewerId: string,
  cursor?: string | null,
): Promise<{ items: NotificationItem[]; nextCursor: string | null }> {
  const page = await listNotifications(viewerId, cursor);
  const items = await Promise.all(
    page.notifications.map(async (view) =>
      toNotificationItem(view, view.thumbKey ? await sign(view.thumbKey) : null),
    ),
  );
  return { items, nextCursor: page.nextCursor };
}
