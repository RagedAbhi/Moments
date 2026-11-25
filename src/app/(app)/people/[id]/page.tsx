import type { Metadata } from "next";
import { PageMotion } from "@/components/shell/page-motion";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { FriendActions } from "@/components/profile/friend-actions";
import { ProfileFeed } from "@/components/profile/profile-feed";
import {
  ProfileTabs,
  pickTab,
  type ProfileTab,
} from "@/components/profile/profile-tabs";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { isDataError } from "@/lib/data/errors";
import { getFriend } from "@/lib/data/friends";
import { loadProfilePosts } from "@/lib/profile";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Profile" };

const TABS: ProfileTab[] = [
  { key: "shared", label: "Shared with you" },
  { key: "together", label: "Together" },
];

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
};

export default function FriendProfilePage(props: Props) {
  return (
    <PageMotion>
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
        <FriendProfile {...props} />
      </Suspense>
    </PageMotion>
  );
}

// Spec 0016 AC-10: anyone who is not an accepted friend is the same not found page. Your own id goes to your profile.
async function FriendProfile({ params, searchParams }: Props) {
  const viewer = await verifySession();
  const { id } = await params;
  if (id === viewer.id) redirect("/profile");

  const tab = pickTab(TABS, (await searchParams).tab);
  const scope = tab === "together" ? "together" : "friend_shared";
  let friend;
  let page;
  try {
    friend = await getFriend(viewer.id, id);
    page = await loadProfilePosts(viewer.id, scope, friend.id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <Link
        href="/profile/circle"
        className="inline-flex min-h-11 items-center self-start text-sm text-muted hover:text-foreground"
      >
        Back to your Circle
      </Link>
      <header className="flex flex-col items-center gap-1 text-center">
        <Avatar
          id={friend.id}
          displayName={friend.displayName}
          size={96}
          labelled={false}
        />
        <h1 className="mt-2 font-serif text-h2 font-medium">
          {friend.displayName}
        </h1>
        <p className="text-sm text-muted">@{friend.username}</p>
        <div className="mt-2">
          <FriendActions
            friend={{ id: friend.id, displayName: friend.displayName }}
          />
        </div>
      </header>

      <ProfileTabs tabs={TABS} active={tab} basePath={`/people/${friend.id}`} />
      <ProfileFeed
        key={tab}
        initial={page.posts}
        viewer={{ id: viewer.id, displayName: viewer.displayName }}
        nextCursor={page.nextCursor}
        scope={scope}
        personId={friend.id}
        empty={
          tab === "together"
            ? `No Moments with both of you in them that ${friend.displayName} did not share.`
            : `${friend.displayName} has not shared a Moment with you yet.`
        }
      />
    </PageContainer>
  );
}
