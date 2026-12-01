import { PageLoader } from "@/components/ui/page-loader";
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
import { BareTopBar } from "@/components/shell/bare-top-bar";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar } from "@/components/ui/avatar";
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
    <Suspense fallback={<PageLoader />}>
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
    <PageContainer width="feed" className="relative flex flex-col gap-6">
      {/* Design test: a centred hero. An accent wash that fades out downwards behind a large picture, the name big and bold, the two
          numbers under it in equal halves, Edit as a pill, then the Moments tabs. Settings is the gear in the top bar. */}
      <BareTopBar />
      <header className="flex flex-col items-center pt-4 text-center">
        <h1 className="sr-only">Your profile</h1>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[24rem] bg-[linear-gradient(to_bottom,color-mix(in_srgb,var(--accent)_30%,transparent),transparent)]"
        />
        <div className="rounded-full p-1.5 shadow-lg">
          <Avatar
            id={viewer.id}
            displayName={viewer.displayName}
            size={96}
            labelled={false}
          />
        </div>
        <p className="mt-4 max-w-full truncate font-serif text-3xl font-bold tracking-tight">
          {viewer.displayName}
        </p>
        <p className="max-w-full truncate text-sm text-muted">
          @{viewer.username}
        </p>
        {/* Two equal halves with a thin rule between them, so the numbers sit centred under the name. */}
        <div className="mt-5 grid w-full max-w-xs grid-cols-2 divide-x divide-border">
          <div className="flex flex-col items-center gap-0.5 px-4">
            <span className="font-serif text-2xl font-semibold leading-none">{moments}</span>
            <span className="text-label font-medium uppercase text-muted">
              {moments === 1 ? "Moment" : "Moments"}
            </span>
          </div>
          <Link
            href="/profile/circle"
            aria-label={`${count} ${count === 1 ? "person" : "people"} in your Circle`}
            className="press flex flex-col items-center gap-0.5 px-4 hover:text-accent"
          >
            <span className="font-serif text-2xl font-semibold leading-none">{count}</span>
            <span className="text-label font-medium uppercase text-muted">In Circle</span>
          </Link>
        </div>
        <Link
          href="/settings/profile"
          className="press glass mt-5 inline-flex min-h-11 items-center rounded-full px-8 text-sm font-medium text-foreground"
        >
          Edit profile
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
