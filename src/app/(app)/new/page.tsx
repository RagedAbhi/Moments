import type { Metadata } from "next";
import { HideChrome } from "@/components/shell/hide-chrome";
import { Suspense } from "react";
import { NewMoment } from "@/components/moments/new-moment";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { listFriends } from "@/lib/data/friends";
import { reserveMomentId } from "@/lib/data/moments";
import { repairPendingTags } from "@/lib/data/tags";
import { makeReservation } from "@/lib/reservation";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "New Moment" };

export default function NewMomentPage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="wide">
          <HideChrome />
          <Skeleton className="flex flex-col gap-6">
            <SkeletonBlock className="h-9 w-1/2" />
            <div className="grid gap-6 md:grid-cols-2">
              <SkeletonBlock className="h-64 w-full" />
              <div className="flex flex-col gap-4">
                <SkeletonBlock className="h-11 w-full" />
                <SkeletonBlock className="h-32 w-full" />
                <SkeletonBlock className="h-11 w-full" />
              </div>
            </div>
          </Skeleton>
        </PageContainer>
      }
    >
      <New />
    </Suspense>
  );
}

async function New() {
  const viewer = await verifySession();
  // Settle any pending tag a failed update left behind (spec 0006).
  await repairPendingTags(viewer.id);
  // Reloading makes a new id; photos uploaded under the old one are accepted orphans (spec 0001).
  const id = reserveMomentId();
  const token = makeReservation(viewer.id, id);
  const friends = (await listFriends(viewer.id)).map(
    ({ id, displayName, username }) => ({ id, displayName, username }),
  );

  return (
    <PageContainer width="wide" className="flex flex-col gap-6">
      <NewMoment
        momentId={id}
        token={token}
        me={{ id: viewer.id, displayName: viewer.displayName }}
        friends={friends}
      />
    </PageContainer>
  );
}
