import "server-only";
import { listMentionedIn } from "@/lib/data/echoes";
import type { EchoPreview, FeedPostData, PostRelation } from "@/lib/data/feed";
import { describePosts } from "@/lib/data/feed";
import { LIMITS } from "@/lib/data/rules";
import { signedPhotoUrl } from "@/lib/storage";

export type FeedPhoto = {
  id: string;
  /** Storage key, only used to ask for the full size link in the viewer. */
  key: string;
  /** A signed link, or null when signing failed (the placeholder shows). */
  url: string | null;
  width: number;
  height: number;
};

/** What one post needs. Plain values only, so it can cross to the browser (spec 0010). */
export type FeedPost = {
  id: string;
  title: string;
  eventDate: string;
  place?: string;
  story?: string;
  href: string;
  author: { id: string; displayName: string };
  photos: FeedPhoto[];
  likedBy: { id: string; displayName: string }[];
  viewerLiked: boolean;
  relation: PostRelation;
  echoCount: number;
  echoFull: boolean;
  latestEchoes: EchoPreview[];
};

async function sign(key: string): Promise<string | null> {
  try {
    return await signedPhotoUrl(key);
  } catch {
    return null;
  }
}

/**
 * Spec 0010: signs the photos after the Moments were read for this viewer. The first photo gets the full size
 * link (sharp on 2x screens), the rest the thumbnail link. Nothing is stored.
 */
export async function toFeedPosts(
  viewerId: string,
  data: FeedPostData[],
): Promise<FeedPost[]> {
  return Promise.all(
    data.map(async ({ moment: m, relation, echoCount, echoFull, latestEchoes }) => ({
      id: m.id,
      title: m.title,
      eventDate: m.eventDate,
      place: m.place,
      story: m.story,
      href: `/moments/${m.id}`,
      author: m.companions.find((c) => c.id === m.authorId) ?? {
        id: m.authorId,
        displayName: "Someone",
      },
      photos: await Promise.all(
        m.keepsakes.map(async (k, i) => ({
          id: k.id,
          key: k.key,
          url: await sign(i === 0 ? k.key : k.thumbKey),
          width: k.width,
          height: k.height,
        })),
      ),
      likedBy: m.likedBy,
      viewerLiked: m.likedBy.some((p) => p.id === viewerId),
      relation,
      echoCount,
      echoFull,
      latestEchoes,
    })),
  );
}

/**
 * Spec 0010 AC-17: one page of the "You were mentioned in" section. Moments the viewer is already a Companion
 * of are left out, so a page can hold fewer posts. A Moment mentioned in several Echoes can come back on a later
 * page; the list drops those repeats on its side.
 */
export async function listMentionedPosts(
  viewerId: string,
  cursor?: string | null,
): Promise<{ posts: FeedPost[]; nextCursor: string | null }> {
  let next = cursor;
  for (let tries = 0; tries < 5; tries += 1) {
    const page = await listMentionedIn(viewerId, next, LIMITS.feedPageSize);
    const readerOnly = page.moments.filter(
      (m) => !m.companions.some((c) => c.id === viewerId),
    );
    if (readerOnly.length > 0 || !page.nextCursor || tries === 4) {
      return {
        posts: await toFeedPosts(
          viewerId,
          await describePosts(viewerId, readerOnly),
        ),
        nextCursor: page.nextCursor,
      };
    }
    next = page.nextCursor;
  }
  return { posts: [], nextCursor: null };
}
