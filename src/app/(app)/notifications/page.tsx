import type { Metadata } from "next";
import { PageMotion } from "@/components/shell/page-motion";
import { Suspense } from "react";
import { NotificationList } from "@/components/notifications/notification-list";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { countUnread } from "@/lib/data/notifications";
import { loadInbox } from "@/lib/inbox";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Notifications" };

// The inbox (spec 0011). Opening it marks nothing read; a tap or Mark all read does.

export default function NotificationsPage() {
  return (
    <PageMotion>
      <PageContainer width="feed" className="flex flex-col gap-6">
        <h1 className="sr-only">Notifications</h1>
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
    </PageMotion>
  );
}

async function Inbox() {
  const viewer = await verifySession();
  const [page, unread] = await Promise.all([
    loadInbox(viewer.id),
    countUnread(viewer.id),
  ]);
  return (
    <NotificationList
      initialItems={page.items}
      initialCursor={page.nextCursor}
      initialUnread={unread}
    />
  );
}
