import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleSearch } from "@/components/circle/circle-search";
import { IncomingRequestRow, OutgoingRequestRow } from "@/components/circle/friend-lists";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { listRequests } from "@/lib/data/friends";
import { repairPendingTagsFor } from "@/lib/data/tags";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Circle" };

export default function CirclePage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="h-9 w-1/3" />
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </Skeleton>
        </PageContainer>
      }
    >
      <Circle />
    </Suspense>
  );
}

// Spec 0016 AC-7: a search box at the top and your pending requests under it. Your Circle list is behind the count
// on your profile, and Invite someone is in Settings.
async function Circle() {
  const viewer = await verifySession();
  // Settle any pending tag a failed update left behind, before the request lines are counted (spec 0006).
  await repairPendingTagsFor(viewer.id);
  const requests = await listRequests(viewer.id);
  const waiting = requests.incoming.length + requests.outgoing.length;

  return (
    <PageContainer width="feed" className="flex flex-col gap-8">
      <h1 className="text-display">Circle</h1>

      <CircleSearch />

      <section id="requests" aria-labelledby="requests-heading" className="flex flex-col gap-4 scroll-mt-20">
        <h2 id="requests-heading" className="text-h3 font-sans">
          {waiting > 0 ? `Pending requests (${waiting})` : "Pending requests"}
        </h2>
        {waiting === 0 ? (
          <p className="text-muted">No requests are waiting. When someone asks to join your Circle, it shows up here.</p>
        ) : null}
        {requests.incoming.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted">Waiting on you</h3>
            <ul className="divide-y divide-border">
              {requests.incoming.map((person) => (
                <IncomingRequestRow key={person.id} person={person} taggedCount={person.taggedCount} />
              ))}
            </ul>
          </div>
        ) : null}
        {requests.outgoing.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted">Waiting on them</h3>
            <ul className="divide-y divide-border">
              {requests.outgoing.map((person) => (
                <OutgoingRequestRow key={person.id} person={person} />
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </PageContainer>
  );
}
