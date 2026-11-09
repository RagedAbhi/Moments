"use server";

import { isDataError } from "@/lib/data/errors";
import { describePosts } from "@/lib/data/feed";
import { listHearth } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import { toFeedPosts, type FeedPost } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { getCurrentUser } from "@/lib/session";

// The Hearth feed's next page (spec 0010 AC-2). The viewer comes from the session, never the browser.
// A signed out person gets data back instead of a redirect, because the caller is a scroll handler, not a page.

export type HearthMoreResult =
  | { status: "ok"; posts: FeedPost[]; nextCursor: string | null }
  | { status: "error"; message: string }
  | { status: "signed_out" };

export async function loadMoreHearthAction(cursor: string): Promise<HearthMoreResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (typeof cursor !== "string" || cursor.length === 0 || cursor.length > 200) {
    return { status: "error", message: MESSAGES.generic };
  }
  try {
    const page = await listHearth(viewer.id, cursor, LIMITS.feedPageSize);
    const posts = await toFeedPosts(viewer.id, await describePosts(viewer.id, page.moments));
    return { status: "ok", posts, nextCursor: page.nextCursor };
  } catch (error) {
    if (isDataError(error, "INVALID_CURSOR")) return { status: "error", message: MESSAGES.generic };
    throw error;
  }
}
