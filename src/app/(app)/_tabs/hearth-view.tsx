import { PageLoader } from "@/components/ui/page-loader";
import Link from "next/link";
import { Reveal } from "@/components/shell/page-motion";
import { Suspense } from "react";
import { InstallBanner } from "@/components/install/install-banner";
import { FeedList } from "@/components/post/feed-list";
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
import { toFeedPosts } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { verifySession } from "@/lib/session";

// The Hearth (scope 6, spec 0010): the Moments you are a Companion in as a single column feed, newest shared
// first, 10 at a time. The first page is read here; the next ones load as the person scrolls.

export function HearthView(props: {
  searchParams: Promise<{
    deleted?: string | string[];
    shared?: string | string[];
  }>;
}) {
  return (
    <Suspense
      fallback={<PageLoader />}
    >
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
  const posts = await toFeedPosts(
    viewer.id,
    await describePosts(viewer.id, page.moments),
  );
  const me = {
    id: viewer.id,
    displayName: viewer.displayName,
    username: viewer.username,
  };

  return (
    <PageContainer width="feed" className="flex flex-col">
      {deleted === "1" ? <UrlToast message={MESSAGES.momentDeleted} /> : null}
      {sharedId ? <UrlToast message={MESSAGES.momentShared} /> : null}
      <h1 className="sr-only">Home</h1>
      <InstallBanner />
      {fullName ? null : <FullNameBanner />}
      {/* Album opening (design test): Once Upon Today when there is one, so the feed has a beginning
          instead of starting under the top bar. */}
      <div className="flex flex-col gap-5 pt-2">
        <OnThisDay />
      </div>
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
      ) : posts.length > 0 ? (
        <FeedList
          initialPosts={posts}
          initialCursor={page.nextCursor}
          viewer={me}
          highlightId={sharedId}
        />
      ) : null}
    </PageContainer>
  );
}
