"use server";

import { z } from "zod";
import { isDataError } from "@/lib/data/errors";
import { MESSAGES } from "@/lib/messages";
import type { FeedPost } from "@/lib/hearth";
import { loadProfilePosts } from "@/lib/profile";
import { getCurrentUser } from "@/lib/session";

// Spec 0016. The next page of a profile's posts. The viewer comes from the session, never the browser. A signed out
// person gets data back instead of a redirect, because the caller is a Load more button, not a page.

export type ProfileMoreResult =
  | { status: "ok"; posts: FeedPost[]; nextCursor: string | null }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "signed_out" };

const inputSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.enum(["mine", "tagged"]), personId: z.undefined().optional(), cursor: z.string().min(1).max(200).optional() }),
  z.object({ scope: z.enum(["friend_shared", "together"]), personId: z.string().min(1).max(40), cursor: z.string().min(1).max(200).optional() }),
]);

export async function loadProfileMomentsAction(
  scope: string,
  personId?: string,
  cursor?: string,
): Promise<ProfileMoreResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  const parsed = inputSchema.safeParse({ scope, personId: personId ?? undefined, cursor: cursor ?? undefined });
  if (!parsed.success) return { status: "error", message: MESSAGES.generic };
  try {
    const page = await loadProfilePosts(viewer.id, parsed.data.scope, parsed.data.personId, parsed.data.cursor);
    return { status: "ok", ...page };
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return { status: "not_found" };
    if (isDataError(error, "INVALID_CURSOR")) return { status: "error", message: MESSAGES.generic };
    throw error;
  }
}
