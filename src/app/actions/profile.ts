"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDataError } from "@/lib/data/errors";
import { THROTTLE } from "@/lib/data/rules";
import { consumeRate, displayNameKey } from "@/lib/data/throttle";
import { changeProfileNames } from "@/lib/data/users";
import type { FormState } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";
import type { FeedPost } from "@/lib/hearth";
import { loadProfilePosts } from "@/lib/profile";
import { getCurrentUser, verifySession } from "@/lib/session";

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

// Spec 0018 AC-19. Edit profile: the display name. The person comes from the session, never the form.
const nameSchema = z.object({ displayName: z.string().max(200), fullName: z.string().max(200).optional() });

export async function updateDisplayName(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await verifySession();
  const fullNameField = formData.get("fullName");
  const parsed = nameSchema.safeParse({
    displayName: formData.get("displayName") ?? "",
    fullName: typeof fullNameField === "string" ? fullNameField : undefined,
  });
  const typed = parsed.success ? parsed.data.displayName : "";
  const typedFull = parsed.success ? parsed.data.fullName : undefined;
  const values: Record<string, string> = { displayName: typed, ...(typedFull !== undefined ? { fullName: typedFull } : {}) };

  try {
    await consumeRate(displayNameKey(viewer.id), THROTTLE.displayNameChangesMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return { message: MESSAGES.slowDown, values };
    throw error;
  }

  try {
    const saved = await changeProfileNames(viewer.id, { displayName: typed, fullName: typedFull });
    revalidatePath("/", "layout");
    return {
      ok: true,
      message: "Saved.",
      values: { displayName: saved.displayName, ...(saved.fullName !== undefined ? { fullName: saved.fullName } : {}) },
    };
  } catch (error) {
    if (isDataError(error, "INVALID_DISPLAY_NAME")) {
      return { errors: { displayName: MESSAGES.displayNameInvalid }, values };
    }
    if (isDataError(error, "INVALID_FULL_NAME")) {
      return { errors: { fullName: MESSAGES.fullNameInvalid }, values };
    }
    throw error;
  }
}
