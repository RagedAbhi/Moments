"use server";

import { z } from "zod";
import { isDataError } from "@/lib/data/errors";
import { describePosts } from "@/lib/data/feed";
import { listHearth } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import {
  attachPhotoAccents,
  loadOnThisDay,
  toFeedPosts,
  type FeedPost,
  type OnThisDayItem,
} from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { getCurrentUser } from "@/lib/session";

// The Hearth feed's next page (spec 0010 AC-2). The viewer comes from the session, never the browser.
// A signed out person gets data back instead of a redirect, because the caller is a scroll handler, not a page.

export type HearthMoreResult =
  | { status: "ok"; posts: FeedPost[]; nextCursor: string | null }
  | { status: "error"; message: string }
  | { status: "signed_out" };

export async function loadMoreHearthAction(
  cursor: string,
): Promise<HearthMoreResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (
    typeof cursor !== "string" ||
    cursor.length === 0 ||
    cursor.length > 200
  ) {
    return { status: "error", message: MESSAGES.generic };
  }
  try {
    const page = await listHearth(viewer.id, cursor, LIMITS.feedPageSize);
    const posts = await attachPhotoAccents(
      await toFeedPosts(
        viewer.id,
        await describePosts(viewer.id, page.moments),
      ),
    );
    return { status: "ok", posts, nextCursor: page.nextCursor };
  } catch (error) {
    if (isDataError(error, "INVALID_CURSOR"))
      return { status: "error", message: MESSAGES.generic };
    throw error;
  }
}

export type OnThisDayResult =
  | { status: "ok"; tiles: OnThisDayItem[] }
  | { status: "error"; message: string }
  | { status: "signed_out" };

const todaySchema = z.object({
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  year: z.number().int().min(1901).max(2200),
});

// Spec 0013 AC-11. The month, day and year are the viewer's own today, sent from the browser, because only the
// browser knows their time zone. They are checked as whole numbers; bad input gives no tiles. The viewer comes
// from the session and only Moments they are a Companion in are read, so nothing the Hearth hides is shown.
export async function loadOnThisDayAction(
  month: number,
  day: number,
  year: number,
): Promise<OnThisDayResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  const parsed = todaySchema.safeParse({ month, day, year });
  if (!parsed.success) return { status: "ok", tiles: [] };
  try {
    return { status: "ok", tiles: await loadOnThisDay(viewer.id, parsed.data) };
  } catch {
    return { status: "error", message: MESSAGES.generic };
  }
}
