import Link from "next/link";
import { Reveal } from "@/components/shell/page-motion";
import { Suspense } from "react";
import { InstallBanner } from "@/components/install/install-banner";
import { DeckSkeleton } from "@/components/post/deck-skeleton";
import { MomentDeck } from "@/components/post/moment-deck";
import { OnThisDay } from "@/components/post/on-this-day";
import { FullNameBanner } from "@/components/profile/full-name-banner";
import { UrlToast } from "@/components/moments/url-toast";
import { PageContainer } from "@/components/shell/page-container";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { describePosts } from "@/lib/data/feed";
import { listHearth } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import { getOwnFullName } from "@/lib/data/users";
import { attachPhotoAccents, toFeedPosts } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { verifySession } from "@/lib/session";

// The Hearth (scope 6, spec 0010): the Moments you are a Companion in as a deck of cards, newest shared
// first, 10 at a time. The first page is read here; the next ones load as the person scrolls.

export function HearthView(props: {
  searchParams: Promise<{
    deleted?: string | string[];
    shared?: string | string[];
  }>;
}) {
  return (
    <Suspense fallback={<DeckSkeleton />}>
      <Reveal>
        <Hearth {...props} />
      </Reveal>
    </Suspense>
  );
}

async function Hearth({
  searchParams,
}: {
  searchParams: Promise<{
    deleted?: string | string[];
    shared?: string | string[];
  }>;
}) {
  const viewer = await verifySession();
  const { deleted, shared } = await searchParams;
  const sharedId = typeof shared === "string" ? shared : undefined;
  const [page, fullName] = await Promise.all([
    listHearth(viewer.id, null, LIMITS.feedPageSize),
    getOwnFullName(viewer.id),
  ]);
  const posts = await attachPhotoAccents(
    await toFeedPosts(viewer.id, await describePosts(viewer.id, page.moments)),
  );
  const me = {
    id: viewer.id,
    displayName: viewer.displayName,
    username: viewer.username,
  };

  return (
    <>
      {deleted === "1" ? <UrlToast message={MESSAGES.momentDeleted} /> : null}
      {sharedId ? <UrlToast message={MESSAGES.momentShared} /> : null}
      <h1 className="sr-only">Home</h1>
      {/* One screen: the notices first, then the deck in whatever height they leave. */}
      <div className={posts.length > 0 ? "home-screen" : undefined}>
        <div className="home-notices">
          <InstallBanner />
          {fullName ? null : <FullNameBanner />}
        </div>
        {posts.length > 0 ? (
          <MomentDeck
            initialPosts={posts}
            initialCursor={page.nextCursor}
            viewer={me}
            highlightId={sharedId}
          />
        ) : null}
      </div>
      <PageContainer width="feed" className="relative flex flex-col gap-5">
        {posts.length === 0 ? (
          <EmptyState
            title="Home is empty"
            action={
              <Link href="/new" className={buttonClass("primary")}>
                New Moment
              </Link>
            }
          >
            Share the first Moment, or add friends to see theirs.
          </EmptyState>
        ) : null}
        {/* Once Upon Today, when there is one. */}
        <OnThisDay />
      </PageContainer>
    </>
  );
}
