"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  classifyMentions,
  addEcho,
  deleteEcho,
  findOwnEcho,
  echoAccess,
  listMentionable,
  reserveEchoId,
  type Mentionable,
} from "@/lib/data/echoes";
import { latestEchoPreview, type EchoPreview } from "@/lib/data/feed";
import { isDataError } from "@/lib/data/errors";
import { getMoment } from "@/lib/data/moments";
import { LIMITS } from "@/lib/data/rules";
import { listMentionedPosts, type FeedPost } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { getCurrentUser } from "@/lib/session";

// Echoes (spec 0009). The viewer always comes from the session, never from the browser. These actions answer
// a signed out person with data (`signed_out`) and never redirect, because the caller is a button, not a page.
// Nothing here logs the words someone wrote.

export type AddEchoResult =
  | {
      status: "ok";
      nextId: string | null;
      preview: { echoCount: number; latestEchoes: EchoPreview[] };
    }
  | { status: "gone" }
  | {
      status: "error";
      message: string;
      fields?: Record<string, string>;
      badPeople?: string[];
    }
  | { status: "signed_out" };

const addSchema = z.object({
  momentId: z.string().max(40),
  id: z.string().max(40),
  // Trimmed first, then counted, the same way the box counts in the browser (spec 0009 value sourcing).
  text: z
    .string()
    .trim()
    .min(1, MESSAGES.echoNeedsWords)
    .max(LIMITS.echoTextMax, MESSAGES.echoTooLong),
  mentionIds: z
    .array(z.string().max(40))
    .max(LIMITS.mentionsMax, MESSAGES.echoTooManyMentions),
});

export type AddEchoInput = z.input<typeof addSchema>;

const fail = (
  message: string,
  extra: { fields?: Record<string, string>; badPeople?: string[] } = {},
): AddEchoResult => ({
  status: "error",
  message,
  ...extra,
});

/** A fresh id for the next Echo, or null when this person cannot add another (the page then shows why). */
async function nextEchoId(
  viewerId: string,
  momentId: string,
): Promise<string | null> {
  try {
    return await reserveEchoId(viewerId, momentId);
  } catch (error) {
    if (isDataError(error)) return null;
    throw error;
  }
}

function refresh(momentId: string) {
  revalidatePath(`/moments/${momentId}`);
  revalidatePath("/");
}

export async function addEchoAction(
  input: AddEchoInput,
): Promise<AddEchoResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };

  const parsed = addSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const name = String(issue.path[0] ?? "form");
      if (name === "momentId" || name === "id") return fail(MESSAGES.generic);
      fields[name === "mentionIds" ? "mentions" : name] ??= issue.message;
    }
    return fail(fields.text ?? fields.mentions ?? MESSAGES.generic, { fields });
  }
  const { momentId, id, text, mentionIds } = parsed.data;

  // (1) A repeat share (double tap, or a retry after a lost reply) finds the Echo already saved and succeeds,
  // before any limit is checked, so a retry at the cap or the rate limit still works. Different words under the
  // same id means the page came back from the back button, and nothing is saved.
  const repeat = await settleRepeat(viewer.id, momentId, id, text);
  if (repeat) return repeat;

  // (2) Name anyone who can no longer be mentioned, so their chips can say so.
  if (mentionIds.length > 0) {
    let sorted;
    try {
      sorted = await classifyMentions(viewer.id, momentId, mentionIds);
    } catch (error) {
      if (isDataError(error, "NOT_FOUND")) return { status: "gone" };
      throw error;
    }
    if (sorted.invalid.length > 0) {
      return fail(MESSAGES.echoCannotMention, {
        fields: { mentions: MESSAGES.echoCannotMention },
        badPeople: sorted.invalid,
      });
    }
  }

  // (3) Save. The data layer checks who may add, the cap and the rate limit, then writes.
  try {
    await addEcho(viewer.id, { id, momentId, text, mentionIds });
  } catch (error) {
    if (isDataError(error, "ECHO_EXISTS")) {
      // Two shares raced: if the Echo is there and mine with the same words, it worked.
      return (
        (await settleRepeat(viewer.id, momentId, id, text)) ??
        fail(MESSAGES.echoAlreadyAdded)
      );
    }
    if (isDataError(error, "INVALID_ECHO")) {
      const message =
        text.length > LIMITS.echoTextMax
          ? MESSAGES.echoTooLong
          : MESSAGES.echoNeedsWords;
      return fail(message, { fields: { text: message } });
    }
    if (
      isDataError(error, "INVALID_MENTION") ||
      isDataError(error, "NOT_A_FRIEND")
    ) {
      // Someone stopped being a friend between the check and the save.
      return fail(MESSAGES.echoCannotMention, {
        fields: { mentions: MESSAGES.echoCannotMention },
        badPeople: [],
      });
    }
    if (
      isDataError(error, "CANNOT_ADD_ECHO") ||
      isDataError(error, "NOT_COMPANION")
    )
      return fail(MESSAGES.echoCannotAdd);
    if (isDataError(error, "ECHO_LIMIT")) return fail(MESSAGES.echoFull);
    if (isDataError(error, "THROTTLED")) return fail(MESSAGES.echoThrottled);
    if (isDataError(error, "NOT_FOUND")) return { status: "gone" };
    throw error;
  }

  refresh(momentId);
  return okResult(viewer.id, momentId);
}

async function okResult(viewerId: string, momentId: string): Promise<AddEchoResult> {
  const [nextId, preview] = await Promise.all([
    nextEchoId(viewerId, momentId),
    latestEchoPreview(momentId),
  ]);
  return { status: "ok", nextId, preview };
}

async function settleRepeat(
  viewerId: string,
  momentId: string,
  id: string,
  text: string,
): Promise<AddEchoResult | null> {
  const saved = await findOwnEcho(viewerId, momentId, id);
  if (!saved) return null;
  if (saved.text.trim() !== text) return fail(MESSAGES.echoAlreadyAdded);
  refresh(momentId);
  return okResult(viewerId, momentId);
}

export type PrepareEchoResult =
  | { status: "ok"; echoId: string; people: Mentionable[] }
  | { status: "error"; message: string }
  | { status: "gone" }
  | { status: "signed_out" };

/**
 * Spec 0010 AC-13. Asked for the first time the Echo field is focused: a fresh Echo id and the people the viewer
 * may mention. Only someone who may add an Echo gets either.
 */
export async function prepareEchoAction(momentId: string): Promise<PrepareEchoResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (typeof momentId !== "string" || momentId.length === 0 || momentId.length > 40)
    return { status: "error", message: MESSAGES.prepareFailed };
  try {
    const echoId = await reserveEchoId(viewer.id, momentId);
    const people = await listMentionable(viewer.id, momentId);
    return { status: "ok", echoId, people };
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return { status: "gone" };
    if (isDataError(error, "ECHO_LIMIT")) return { status: "error", message: MESSAGES.echoFull };
    if (isDataError(error, "CANNOT_ADD_ECHO") || isDataError(error, "NOT_COMPANION"))
      return { status: "error", message: MESSAGES.echoCannotAdd };
    throw error;
  }
}

export type DeleteEchoResult =
  | { status: "ok" }
  | { status: "error"; message: string }
  | { status: "signed_out" };

export async function deleteEchoAction(
  momentId: string,
  echoId: string,
): Promise<DeleteEchoResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (
    typeof momentId !== "string" ||
    typeof echoId !== "string" ||
    momentId.length > 40 ||
    echoId.length > 40
  ) {
    return { status: "error", message: MESSAGES.echoDeleteFailed };
  }

  try {
    // The Echo must really be on this Moment, so a mismatched pair cannot be used to probe other Moments.
    const moment = await getMoment(viewer.id, momentId);
    if (!moment.echoes.some((e) => e.id === echoId))
      return { status: "error", message: MESSAGES.echoDeleteFailed };
    await deleteEcho(viewer.id, echoId);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND"))
      return { status: "error", message: MESSAGES.echoDeleteFailed };
    // Spec 0023: no audit line, no delete.
    if (isDataError(error, "AUDIT_FAILED"))
      return { status: "error", message: MESSAGES.auditFailed };
    throw error;
  }
  refresh(momentId);
  return { status: "ok" };
}

export type MentionedMoreResult =
  | { status: "ok"; posts: FeedPost[]; nextCursor: string | null }
  | { status: "error"; message: string }
  | { status: "signed_out" };

/** The "You were mentioned in" section's "Show more" on the Hearth (spec 0009 AC-9). */
export async function loadMoreMentionedAction(
  cursor: string,
): Promise<MentionedMoreResult> {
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
    const page = await listMentionedPosts(viewer.id, cursor);
    return { status: "ok", posts: page.posts, nextCursor: page.nextCursor };
  } catch (error) {
    if (isDataError(error, "INVALID_CURSOR"))
      return { status: "error", message: MESSAGES.generic };
    throw error;
  }
}

export type EchoThreadItem = {
  id: string;
  author: { id: string; displayName: string };
  text: string;
  createdAt: string;
  photoCount: number;
  /** Newest like first, like the Moment page. */
  likedBy: { id: string; displayName: string }[];
};

export type EchoThreadResult =
  | {
      status: "ok";
      echoes: EchoThreadItem[];
      /** Only a Companion who is the author or a friend of the author can like (same rule as the Moment page). */
      canLike: boolean;
      viewer: { id: string; displayName: string };
    }
  | { status: "error"; message: string }
  | { status: "gone" }
  | { status: "signed_out" };

/**
 * Spec 0013 AC-9. The thread for the Echo panel, oldest first. It reads through `getMoment`, so the same access
 * rule as the Moment page applies: a stranger, or a former friend who was never a Companion, gets `gone`.
 * The words of an Echo are returned to the person allowed to read them and are never logged.
 */
export async function loadEchoThreadAction(momentId: string): Promise<EchoThreadResult> {
  const viewer = await getCurrentUser();
  if (!viewer) return { status: "signed_out" };
  if (typeof momentId !== "string" || momentId.length === 0 || momentId.length > 40)
    return { status: "error", message: MESSAGES.generic };
  try {
    const moment = await getMoment(viewer.id, momentId);
    const echoes = [...moment.echoes]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((e) => ({
        id: e.id,
        author: { id: e.author.id, displayName: e.author.displayName },
        text: e.text,
        createdAt: e.createdAt.toISOString(),
        photoCount: e.keepsakes.length,
        likedBy: e.likedBy.map((p) => ({ id: p.id, displayName: p.displayName })),
      }));
    const access = await echoAccess(viewer.id, momentId);
    return {
      status: "ok",
      echoes,
      canLike: access === "can_add" || access === "full",
      viewer: { id: viewer.id, displayName: viewer.displayName },
    };
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) return { status: "gone" };
    throw error;
  }
}
