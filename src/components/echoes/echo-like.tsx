"use client";

import { useRef, useState } from "react";
import { setEchoLikeAction, type SetLikeResult } from "@/app/actions/likes";
import { LikedBy } from "@/components/post/liked-by";
import type { Person } from "@/components/ui/avatar";
import { HeartIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { MESSAGES, likeNotAllowed } from "@/lib/messages";

/**
 * The heart and "Liked by" line under one Echo. The heart changes at once and the server is asked for the wanted
 * state, never a toggle; a refusal or failure puts it back and says why. When `canLike` is false (a reader who is not
 * a Companion, or not a friend of the Moment's author) the heart is not shown, only who liked it.
 */
export function EchoLike({
  momentId,
  echoId,
  viewer,
  authorName,
  initial,
  canLike,
}: {
  momentId: string;
  echoId: string;
  viewer: Person;
  authorName: string;
  initial: Person[];
  canLike: boolean;
}) {
  const [likedBy, setLikedBy] = useState<Person[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const confirmed = useRef<Person[]>(initial);
  const busy = useRef(false);
  const liked = likedBy.some((p) => p.id === viewer.id);

  async function press() {
    if (busy.current) return;
    busy.current = true;
    const next = !liked;
    setError(null);
    setLikedBy((cur) =>
      next ? [viewer, ...cur.filter((p) => p.id !== viewer.id)] : cur.filter((p) => p.id !== viewer.id),
    );
    const result = await setEchoLikeAction(momentId, echoId, next).catch(
      (): SetLikeResult => ({ status: "error", message: MESSAGES.likeFailed }),
    );
    busy.current = false;
    if (result.status === "ok") {
      confirmed.current = result.likedBy;
      setLikedBy(result.likedBy);
      return;
    }
    setLikedBy(confirmed.current);
    if (result.status === "signed_out") setError(MESSAGES.likeSignedOut);
    else if (result.status === "gone") setError(MESSAGES.likeFailed);
    else if (result.status === "error")
      setError(result.code === "not_allowed" ? likeNotAllowed(authorName) : result.message);
  }

  if (!canLike && likedBy.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      {canLike ? (
        <button
          type="button"
          aria-label={liked ? "Unlike this Echo" : "Like this Echo"}
          aria-pressed={liked}
          onClick={press}
          className={cn(
            "press -ml-2 inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm",
            liked ? "text-accent" : "text-muted hover:text-foreground",
          )}
        >
          <HeartIcon filled={liked} className="size-5" />
          <span aria-hidden>{likedBy.length > 0 ? likedBy.length : ""}</span>
        </button>
      ) : null}
      <LikedBy likedBy={likedBy} viewerId={viewer.id} />
      {error ? (
        <p role="alert" className="w-full text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
