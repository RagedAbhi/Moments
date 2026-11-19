import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { InstallBanner } from "@/components/install/install-banner";
import { FeedList } from "@/components/post/feed-list";
import { OnThisDay } from "@/components/post/on-this-day";
import { UrlToast } from "@/components/moments/url-toast";
import { PageContainer } from "@/components/shell/page-container";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  PostSkeleton,
  Skeleton,
  SkeletonBlock,
} from "@/components/ui/skeleton";
import { describePosts } from "@/lib/data/feed";
import { listHearth } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import { toFeedPosts } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { verifySession } from "@/lib/session";

// The Hearth (scope 6, spec 0010): the Moments you are a Companion in as a single column feed, newest shared
// first, 10 at a time. The first page is read here; the next ones load as the person scrolls.

export const metadata: Metadata = { title: "The Hearth" };

export default function HearthPage(props: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <div className="flex flex-col gap-8">
            <Skeleton>
              <SkeletonBlock className="h-9 w-1/2" />
            </Skeleton>
            <PostSkeleton />
            <PostSkeleton />
          </div>
        </PageContainer>
      }
    >
      <Hearth {...props} />
    </Suspense>
  );
}

async function Hearth({ searchParams }: PageProps<"/">) {
  const viewer = await verifySession();
  const { deleted } = await searchParams;
  const page = await listHearth(viewer.id, null, LIMITS.feedPageSize);
  const posts = await toFeedPosts(
    viewer.id,
    await describePosts(viewer.id, page.moments),
  );
  const me = { id: viewer.id, displayName: viewer.displayName };

  return (
    <PageContainer width="feed" className="flex flex-col gap-8">
      {deleted === "1" ? <UrlToast message={MESSAGES.momentDeleted} /> : null}
      <h1 className="sr-only">The Hearth</h1>
      <InstallBanner />
      <OnThisDay />
      {posts.length === 0 ? (
        <EmptyState
          title="The Hearth is empty"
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
        />
      ) : null}
    </PageContainer>
  );
}
