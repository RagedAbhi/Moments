"use client";

import { loadProfileMomentsAction } from "@/app/actions/profile";
import type { HearthMoreResult } from "@/app/actions/hearth";
import { FeedList } from "@/components/post/feed-list";
import type { PostViewer } from "@/components/post/post";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";

/**
 * Spec 0016. A profile's Moments as the same posts the Hearth shows, newest first. The first page comes from the
 * server; the next ones load as the person scrolls. The page keys this by tab, so changing tab starts fresh.
 */
export function ProfileFeed({
  initial,
  nextCursor,
  scope,
  personId,
  viewer,
  empty,
}: {
  initial: FeedPost[];
  nextCursor: string | null;
  scope: "mine" | "tagged" | "friend_shared" | "together";
  personId?: string;
  viewer: PostViewer;
  empty: string;
}) {
  if (initial.length === 0) return <p className="py-12 text-center text-muted">{empty}</p>;

  const loadMore = async (cursor: string): Promise<HearthMoreResult> => {
    const result = await loadProfileMomentsAction(scope, personId, cursor);
    if (result.status === "ok" || result.status === "signed_out") return result;
    return { status: "error", message: result.status === "error" ? result.message : MESSAGES.generic };
  };

  return <FeedList initialPosts={initial} initialCursor={nextCursor} viewer={viewer} loadMore={loadMore} />;
}
