import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationList } from "@/components/notifications/notification-list";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { countUnread, listNotifications } from "@/lib/data/notifications";
import { toNotificationItem } from "@/lib/notification-text";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Notifications" };

// The inbox (spec 0011). Opening it marks nothing read; a tap or Mark all read does.

export default function NotificationsPage() {
  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <h1 className="text-display">Notifications</h1>
      <Suspense
        fallback={
          <Skeleton className="flex flex-col gap-3">
            {Array.from({ length: 5 }, (_, i) => (
              <SkeletonBlock key={i} className="h-14 w-full" />
            ))}
          </Skeleton>
        }
      >
        <Inbox />
      </Suspense>
    </PageContainer>
  );
}

async function Inbox() {
  const viewer = await verifySession();
  const [page, unread] = await Promise.all([listNotifications(viewer.id), countUnread(viewer.id)]);
  return (
    <NotificationList
      initialItems={page.notifications.map(toNotificationItem)}
      initialCursor={page.nextCursor}
      initialUnread={unread}
    />
  );
}
