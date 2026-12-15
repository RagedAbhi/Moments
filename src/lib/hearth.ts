import "server-only";
import { listMentionedIn } from "@/lib/data/echoes";
import type { EchoPreview, FeedPostData, PostRelation } from "@/lib/data/feed";
import { describePosts } from "@/lib/data/feed";
import { listOnThisDay } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import { photoAccentForKey, type PhotoAccent } from "@/lib/photo-accent";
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
  /** When the Moment was shared (its creation time, ISO). The browser groups the Hearth by it (spec 0013). */
  sharedAt: string;
  author: { id: string; displayName: string };
  /** The other Companions, the author left out (spec 0013). */
  companions: { id: string; displayName: string }[];
  photos: FeedPhoto[];
  likedBy: { id: string; displayName: string }[];
  viewerLiked: boolean;
  relation: PostRelation;
  echoCount: number;
  echoFull: boolean;
  latestEchoes: EchoPreview[];
  /** Extracted from the lead photo on Home so the front page theme matches the active Moment. */
  accent?: PhotoAccent;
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
    data.map(
      async ({ moment: m, relation, echoCount, echoFull, latestEchoes }) => ({
        id: m.id,
        title: m.title,
        eventDate: m.eventDate,
        place: m.place,
        story: m.story,
        href: `/moments/${m.id}`,
        sharedAt: m.createdAt.toISOString(),
        companions: m.companions
          .filter((c) => c.id !== m.authorId)
          .map((c) => ({ id: c.id, displayName: c.displayName })),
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
      }),
    ),
  );
}

/** Populates `accent` from each post's lead photo thumbnail for the Home deck. */
export async function attachPhotoAccents(
  posts: FeedPost[],
): Promise<FeedPost[]> {
  return Promise.all(
    posts.map(async (post) => {
      const lead = post.photos[0];
      if (!lead) return post;
      const accent = await photoAccentForKey(lead.key);
      return accent ? { ...post, accent } : post;
    }),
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

export type OnThisDayItem = {
  id: string;
  title: string;
  /** For the name of an untitled Moment (spec 0014 AC-4). */
  eventDate: string;
  year: string;
  /** A signed thumbnail link, or null (no photo, or signing failed: the placeholder shows). */
  photoUrl: string | null;
};

/** Spec 0013 AC-11: the On This Day tiles with their thumbnails signed. Nothing is stored. */
export async function loadOnThisDay(
  viewerId: string,
  today: { month: number; day: number; year: number },
): Promise<OnThisDayItem[]> {
  const tiles = await listOnThisDay(viewerId, today);
  return Promise.all(
    tiles.map(async (t) => ({
      id: t.id,
      title: t.title,
      eventDate: t.eventDate,
      year: t.year,
      photoUrl: t.thumbKey ? await sign(t.thumbKey) : null,
    })),
  );
}
