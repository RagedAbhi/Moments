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
      {/* Design test: a centred hero. A soft accent wash behind a large picture, the name big and bold, the two
          numbers under it, Edit as a pill, then a section title over the Moments. Settings is the gear in the top bar. */}
      <header className="flex flex-col items-center pt-4 text-center">
        <h1 className="sr-only">Your profile</h1>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[26rem] bg-[radial-gradient(ellipse_80%_100%_at_50%_40%,color-mix(in_srgb,var(--accent)_28%,transparent),transparent)]"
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
        <dl className="mt-3 flex flex-wrap items-baseline justify-center gap-x-4 text-sm">
          <div className="flex items-baseline gap-1">
            <dd className="font-semibold">{moments}</dd>
            <dt className="text-muted">
              {moments === 1 ? "Moment" : "Moments"}
            </dt>
          </div>
          <Link
            href="/profile/circle"
            aria-label={`${count} ${count === 1 ? "person" : "people"} in your Circle`}
            className="press -my-2 flex items-baseline gap-1 py-2 hover:text-accent"
          >
            <dd className="font-semibold">{count}</dd>
            <dt className="text-muted">in Circle</dt>
          </Link>
        </dl>
        <Link
          href="/settings/profile"
          className="press glass mt-4 inline-flex min-h-11 items-center rounded-full px-6 text-sm font-medium text-foreground"
        >
          Edit profile
        </Link>
      </header>

      <div>
        <h2 className="font-serif text-xl font-bold tracking-tight">
          Your Moments
        </h2>
        <p className="text-xs text-muted">
          What you shared, and where you are tagged
        </p>
      </div>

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
