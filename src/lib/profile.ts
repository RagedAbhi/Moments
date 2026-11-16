import "server-only";
import { describePosts } from "@/lib/data/feed";
import { listProfileMoments, type ProfileScope } from "@/lib/data/profile";
import { toFeedPosts, type FeedPost } from "@/lib/hearth";

/** One page of a profile, as the same posts the Hearth shows (spec 0016). Photos are signed after the scope check. */
export async function loadProfilePosts(
  viewerId: string,
  scope: ProfileScope,
  personId?: string | null,
  cursor?: string | null,
): Promise<{ posts: FeedPost[]; nextCursor: string | null }> {
  const page = await listProfileMoments(viewerId, scope, personId, cursor);
  return { posts: await toFeedPosts(viewerId, await describePosts(viewerId, page.moments)), nextCursor: page.nextCursor };
}
