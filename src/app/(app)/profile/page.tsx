import type { Metadata } from "next";
import { PageMotion } from "@/components/shell/page-motion";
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
import { buttonClass } from "@/components/ui/button";
import { EditIcon, SettingsIcon } from "@/components/ui/icons";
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
        <Profile {...props} />
      </Suspense>
    </PageMotion>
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
      <header className="relative flex flex-col items-center gap-1 text-center">
        <h1 className="sr-only">Your profile</h1>
        <Link
          href="/settings/profile"
          className={buttonClass(
            "secondary",
            false,
            "absolute right-0 top-0 min-h-9 gap-1.5 px-3 text-sm before:absolute before:-inset-1 before:content-['']",
          )}
        >
          <EditIcon className="size-4" />
          Edit
        </Link>
        {/* Design test: with your picture gone from the top bar, Settings is reached from the You page. */}
        <Link
          href="/settings"
          transitionTypes={["nav-forward"]}
          aria-label="Settings"
          title="Settings"
          className="press absolute left-0 top-0 -ml-2 -mt-1 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-foreground"
        >
          <SettingsIcon className="size-5" />
        </Link>
        <Avatar
          id={viewer.id}
          displayName={viewer.displayName}
          size={96}
          labelled={false}
        />
        <p className="mt-2 font-serif text-h2 font-medium">
          {viewer.displayName}
        </p>
        <p className="text-sm text-muted">@{viewer.username}</p>
        <dl className="mt-4 grid w-full max-w-xs grid-cols-[1fr_auto_1fr] items-center">
          <div className="flex flex-col items-center">
            <dd className="text-xl font-semibold">{moments}</dd>
            <dt className="text-sm text-muted">
              {moments === 1 ? "Moment" : "Moments"}
            </dt>
          </div>
          <span aria-hidden className="h-10 w-px bg-border" />
          <Link
            href="/profile/circle"
            aria-label={`${count} ${count === 1 ? "person" : "people"} in your Circle`}
            className="press flex min-h-11 flex-col items-center"
          >
            <dd className="text-xl font-semibold">{count}</dd>
            <dt className="text-sm text-muted">Circle</dt>
          </Link>
        </dl>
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
