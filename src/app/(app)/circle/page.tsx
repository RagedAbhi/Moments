import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AddFriend } from "@/components/circle/add-friend";
import { FriendList, IncomingRequestRow, OutgoingRequestRow } from "@/components/circle/friend-lists";
import { CreateInvite, InviteRow } from "@/components/circle/invites";
import { PageContainer } from "@/components/shell/page-container";
import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { listFriends, listRequests } from "@/lib/data/friends";
import { repairPendingTagsFor } from "@/lib/data/tags";
import { listOpenInvites } from "@/lib/data/invites";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Circle" };

export default function CirclePage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="h-9 w-1/3" />
            <SkeletonBlock className="h-40 w-full" />
            <SkeletonBlock className="h-40 w-full" />
          </Skeleton>
        </PageContainer>
      }
    >
      <Circle />
    </Suspense>
  );
}

function Section({
  id,
  title,
  headingId,
  children,
}: {
  id?: string;
  title: string;
  headingId?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={headingId ?? `${id}-heading`} className="scroll-mt-20">
      <Card className="flex flex-col gap-4">
        {/* tabIndex -1 lets focus land here after a row is removed (AC-11). */}
        <h2 id={headingId ?? `${id}-heading`} tabIndex={-1} className="text-h3 font-sans outline-none">
          {title}
        </h2>
        {children}
      </Card>
    </section>
  );
}

async function Circle() {
  const viewer = await verifySession();
  // Settle any pending tag a failed update left behind, before the request lines are counted (spec 0006).
  await repairPendingTagsFor(viewer.id);
  const [friends, requests, invites] = await Promise.all([
    listFriends(viewer.id),
    listRequests(viewer.id),
    listOpenInvites(viewer.id),
  ]);
  const hasRequests = requests.incoming.length + requests.outgoing.length > 0;

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <h1 className="text-display">Circle</h1>

      {hasRequests ? (
        <Section id="requests" title="Friend requests">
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
        </Section>
      ) : null}

      <Section headingId="your-circle-heading" title="Your Circle">
        <FriendList friends={friends} />
      </Section>

      <Section id="add-friend" title="Add a friend">
        <AddFriend />
      </Section>

      <Section id="invite" title="Invite someone">
        <p className="text-muted">
          For someone who is not in Moments yet. You make a link and send it. It works once, and when they sign up with
          it you are friends straight away.
        </p>
        <CreateInvite />
        {invites.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted">Open links</h3>
            <ul className="divide-y divide-border">
              {invites.map((invite) => (
                <InviteRow
                  key={invite.id}
                  invite={{
                    id: invite.id,
                    createdAt: invite.createdAt.toISOString(),
                    expiresAt: invite.expiresAt.toISOString(),
                  }}
                />
              ))}
            </ul>
          </div>
        ) : null}
      </Section>
    </PageContainer>
  );
}
