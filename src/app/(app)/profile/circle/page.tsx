import { PageLoader } from "@/components/ui/page-loader";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FriendRow } from "@/components/circle/friend-row";
import { PageContainer } from "@/components/shell/page-container";
import { listFriends } from "@/lib/data/friends";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Your Circle" };

export default function CircleListPage() {
  return (
    <Suspense
      fallback={<PageLoader />}
    >
      <CircleList />
    </Suspense>
  );
}

async function CircleList() {
  const viewer = await verifySession();
  const friends = await listFriends(viewer.id);

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      {/* Design test: the page name and back arrow live in the top bar, like every other page. */}
      <h1 className="sr-only">Your Circle</h1>

      {friends.length === 0 ? (
        <p className="py-8 text-muted">
          No one is in your Circle yet.{" "}
          <Link
            href="/circle"
            className="font-medium text-accent underline underline-offset-4"
          >
            Find someone to add
          </Link>
          .
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {friends.map((friend) => (
            <FriendRow key={friend.id} friend={friend} />
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
