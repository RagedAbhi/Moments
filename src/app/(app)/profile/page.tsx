import type { Metadata } from "next";
import { Reveal } from "@/components/shell/page-motion";
import Link from "next/link";
import { Suspense } from "react";
import { ProfileFeed } from "@/components/profile/profile-feed";
import {
  ProfileTabs,
  pickTab,
  type ProfileTab,
} from "@/components/profile/profile-tabs";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { countCircle } from "@/lib/data/friends";
import { countAuthoredMoments } from "@/lib/data/moments";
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
      <Reveal>
        <Profile {...props} />
      </Reveal>
    </Suspense>
  );
}

async function Profile({ searchParams }: Props) {
  const viewer = await verifySession();
  const tab = pickTab(TABS, (await searchParams).tab);
  const scope = tab === "tagged" ? "tagged" : "mine";
  const [count, moments, page] = await Promise.all([
    countCircle(viewer.id),
    countAuthoredMoments(viewer.id),
    loadProfilePosts(viewer.id, scope),
  ]);

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      {/* Design test: a compact header. Picture on the left, name, username and the two numbers on one block,
          Edit as a quiet text button. Settings is the gear in the top bar on this page. */}
      <header className="flex items-center gap-4">
        <h1 className="sr-only">Your profile</h1>
        <Avatar
          id={viewer.id}
          displayName={viewer.displayName}
          size={64}
          labelled={false}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate font-serif text-title font-semibold tracking-tight">
            {viewer.displayName}
          </p>
          <p className="truncate text-xs text-muted">@{viewer.username}</p>
          <dl className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-meta">
            <div className="flex items-baseline gap-1">
              <dd className="font-semibold">{moments}</dd>
              <dt className="text-muted">
                {moments === 1 ? "Moment" : "Moments"}
              </dt>
            </div>
            <span aria-hidden className="text-border-strong">
              ·
            </span>
            <Link
              href="/profile/circle"
              aria-label={`${count} ${count === 1 ? "person" : "people"} in your Circle`}
              className="press -my-2 flex items-baseline gap-1 py-2 hover:text-accent"
            >
              <dd className="font-semibold">{count}</dd>
              <dt className="text-muted">in Circle</dt>
            </Link>
          </dl>
        </div>
        <Link
          href="/settings/profile"
          className="press -mr-2 inline-flex min-h-11 items-center self-start px-2 text-meta font-medium text-muted hover:text-foreground"
        >
          Edit
        </Link>
      </header>

      <ProfileTabs tabs={TABS} active={tab} basePath="/profile" />
      <ProfileFeed
        key={tab}
        initial={page.posts}
        viewer={{
          id: viewer.id,
          displayName: viewer.displayName,
          username: viewer.username,
        }}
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
