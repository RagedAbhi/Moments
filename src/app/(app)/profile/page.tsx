import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProfileFeed } from "@/components/profile/profile-feed";
import { ProfileTabs, pickTab, type ProfileTab } from "@/components/profile/profile-tabs";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { countCircle } from "@/lib/data/friends";
import { loadProfilePosts } from "@/lib/profile";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Profile" };

const TABS: ProfileTab[] = [
  { key: "shared", label: "Shared by you" },
  { key: "tagged", label: "Tagged in" },
];

type Props = { searchParams: Promise<{ tab?: string | string[] }> };

export default function ProfilePage(props: Props) {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="size-16 rounded-full" />
            <SkeletonBlock className="h-6 w-1/3" />
            <SkeletonBlock className="aspect-[3/1] w-full" />
          </Skeleton>
        </PageContainer>
      }
    >
      <Profile {...props} />
    </Suspense>
  );
}

const circleLine = (count: number) =>
  count === 0 ? "No one in your Circle yet" : count === 1 ? "1 person in your Circle" : `${count} people in your Circle`;

async function Profile({ searchParams }: Props) {
  const viewer = await verifySession();
  const tab = pickTab(TABS, (await searchParams).tab);
  const scope = tab === "tagged" ? "tagged" : "mine";
  const [count, page] = await Promise.all([countCircle(viewer.id), loadProfilePosts(viewer.id, scope)]);

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <header className="flex items-start gap-4">
        <Avatar id={viewer.id} displayName={viewer.displayName} size={64} labelled={false} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-h1">{viewer.displayName}</h1>
          <p className="truncate text-sm text-muted">@{viewer.username}</p>
          <Link
            href="/profile/circle"
            className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            {circleLine(count)}
          </Link>
        </div>
      </header>

      <ProfileTabs tabs={TABS} active={tab} basePath="/profile" />
      <ProfileFeed
        key={tab}
        initial={page.posts}
        viewer={{ id: viewer.id, displayName: viewer.displayName }}
        nextCursor={page.nextCursor}
        scope={scope}
        empty={
          tab === "tagged"
            ? "No one has tagged you in a Moment yet."
            : "You have not shared a Moment yet. Tap the plus to share your first."
        }
      />
    </PageContainer>
  );
}
