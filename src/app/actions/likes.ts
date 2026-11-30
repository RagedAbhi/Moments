"use server";

import { revalidatePath } from "next/cache";
import { isDataError } from "@/lib/data/errors";
import { setEchoLike, setLike } from "@/lib/data/likes";
import { MESSAGES } from "@/lib/messages";
import { getCurrentUser } from "@/lib/session";

// Likes (spec 0010). The viewer always comes from the session. The browser sends the state it wants
// ("liked" or "not liked"), never a toggle. A signed out person gets data back, not a redirect.

export type SetLikeResult =
  | { status: "ok"; liked: boolean; likedBy: { id: string; displayName: string }[] }
  | { status: "error"; message: string; code?: "not_allowed" }
  | { status: "signed_out" }
  | { status: "gone" };

export async function setLikeAction(
  momentId: string,
  liked: boolean,
): Promise<SetLikeResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (
    typeof momentId !== "string" ||
    momentId.length === 0 ||
    momentId.length > 40 ||
    typeof liked !== "boolean"
  ) {
    return { status: "error", message: MESSAGES.likeFailed };
  }

  try {
    const result = await setLike(viewer.id, momentId, liked);
    revalidatePath(`/moments/${momentId}`);
    revalidatePath("/");
    return { status: "ok", ...result };
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return { status: "gone" };
    // "not_allowed" lets the post name the author in its own line (it knows the author, this action does not).
    if (isDataError(error, "CANNOT_LIKE") || isDataError(error, "NOT_COMPANION"))
      return { status: "error", message: MESSAGES.likeFailed, code: "not_allowed" };
    if (isDataError(error, "THROTTLED"))
      return { status: "error", message: MESSAGES.likeThrottled };
    // Type only, never ids or content.
    console.error("like failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: MESSAGES.likeFailed };
  }
}

/** Likes on an Echo: the same shape and rules as `setLikeAction`. `momentId` is only used to refresh the page. */
export async function setEchoLikeAction(
  momentId: string,
  echoId: string,
  liked: boolean,
): Promise<SetLikeResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (
    typeof momentId !== "string" ||
    typeof echoId !== "string" ||
    echoId.length === 0 ||
    echoId.length > 40 ||
    momentId.length > 40 ||
    typeof liked !== "boolean"
  ) {
    return { status: "error", message: MESSAGES.likeFailed };
  }

  try {
    const result = await setEchoLike(viewer.id, echoId, liked);
    revalidatePath(`/moments/${momentId}`);
    return { status: "ok", ...result };
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return { status: "gone" };
    if (isDataError(error, "CANNOT_LIKE") || isDataError(error, "NOT_COMPANION"))
      return { status: "error", message: MESSAGES.likeFailed, code: "not_allowed" };
    if (isDataError(error, "THROTTLED"))
      return { status: "error", message: MESSAGES.likeThrottled };
    console.error("echo like failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: MESSAGES.likeFailed };
  }
}
