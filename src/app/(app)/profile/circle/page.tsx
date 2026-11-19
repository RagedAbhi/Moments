import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FriendRow } from "@/components/circle/friend-row";
import { PageContainer } from "@/components/shell/page-container";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { listFriends } from "@/lib/data/friends";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Your Circle" };

export default function CircleListPage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="h-9 w-1/3" />
            <SkeletonBlock className="h-14 w-full" />
            <SkeletonBlock className="h-14 w-full" />
          </Skeleton>
        </PageContainer>
      }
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
      <header className="flex flex-col gap-1">
        <Link
          href="/profile"
          className="inline-flex min-h-11 items-center self-start text-sm text-muted hover:text-foreground"
        >
          Back to your profile
        </Link>
        <h1 className="text-h1">Your Circle</h1>
      </header>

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
        <ul className="flex flex-col">
          {friends.map((friend) => (
            <FriendRow key={friend.id} friend={friend} />
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
