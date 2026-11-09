import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadMoreMentionedAction } from "@/app/actions/echoes";
import { ResetNotice } from "@/components/auth/reset-notice";
import { InstallBanner } from "@/components/install/install-banner";
import { FeedList } from "@/components/post/feed-list";
import { UrlToast } from "@/components/moments/url-toast";
import { PageContainer } from "@/components/shell/page-container";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { TextLink } from "@/components/ui/text-link";
import { describePosts } from "@/lib/data/feed";
import { listHearth } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import { listMentionedPosts, toFeedPosts } from "@/lib/hearth";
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
          <Skeleton className="flex flex-col gap-6">
            <SkeletonBlock className="h-9 w-1/2" />
            <SkeletonBlock className="aspect-[4/3] w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </Skeleton>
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
  const posts = await toFeedPosts(viewer.id, await describePosts(viewer.id, page.moments));
  // Moments someone mentioned you in (spec 0009 AC-9), so a mentioned person finds them without an inbox.
  const mentioned = await listMentionedPosts(viewer.id);
  const hasMentions = mentioned.posts.length > 0;
  const me = { id: viewer.id, displayName: viewer.displayName };

  return (
    <PageContainer width="feed" className="flex flex-col gap-8">
      {deleted === "1" ? <UrlToast message={MESSAGES.momentDeleted} /> : null}
      <ResetNotice userId={viewer.id} />
      <InstallBanner />
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-display tracking-tight">The Hearth</h1>
          <p className="text-muted">The latest Moments from the people you love.</p>
        </div>
      </header>
      {hasMentions ? (
        <section
          aria-labelledby="mentioned-heading"
          className="flex flex-col gap-4"
        >
          <h2 id="mentioned-heading" className="text-h2">
            You were mentioned in
          </h2>
          <FeedList
            initialPosts={mentioned.posts}
            initialCursor={mentioned.nextCursor}
            loadMore={loadMoreMentionedAction}
            viewer={me}
            mode="button"
          />
        </section>
      ) : null}
      {hasMentions && posts.length > 0 ? (
        <h2 id="moments-heading" className="text-h2">
          Your Moments
        </h2>
      ) : null}
      {posts.length === 0 && !hasMentions ? (
        <EmptyState
          title="The Hearth is empty"
          action={
            <div className="flex flex-col items-center gap-1">
              <Link href="/new" className={buttonClass("primary")}>
                New Moment
              </Link>
              <TextLink href="/settings" standalone>
                Add an email in settings
              </TextLink>
            </div>
          }
        >
          Share the first Moment, or add friends to see theirs. An email on your
          account means you can always reset a lost password yourself.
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
