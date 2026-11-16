"use client";

import Link from "next/link";
import { useState } from "react";
import { EchoIcon, HeartIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { PostRelation } from "@/lib/data/feed";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Spec 0010 AC-6, AC-9, AC-11 and spec 0013 AC-7, AC-8. The heart and the Echo button with their counts. A reader
 * (mentioned only) gets no heart. A former friend gets one only while their old like stands, so they can take it
 * back. The heart pops when it fills. In the feed (`onEchoOpen` given) the Echo icon and the Echo count both open
 * the Echo panel; on the Moment page the Echo icon links to the thread.
 */
export function PostActions({
  relation,
  liked,
  likeCount,
  echoCount,
  gone,
  threadHref,
  onHeart,
  onEchoOpen,
}: {
  relation: PostRelation;
  liked: boolean;
  likeCount: number;
  echoCount: number;
  gone: boolean;
  threadHref: string;
  onHeart: () => void;
  /** Feed only: opens the Echo panel. Without it the Echo icon links to the Moment page thread. */
  onEchoOpen?: () => void;
}) {
  const showHeart = relation === "friend" || (relation === "former_friend" && liked);
  const heartOff = gone;
  const buttonClass =
    "press inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted";

  // The pop plays only when the heart goes from empty to filled, never on first render or when it empties.
  const [seenLiked, setSeenLiked] = useState(liked);
  const [pops, setPops] = useState(0);
  if (seenLiked !== liked) {
    setSeenLiked(liked);
    if (liked) setPops((n) => n + 1);
  }

  const echoLabel = count(echoCount, "Echo", "Echoes");

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {showHeart ? (
        <button
          type="button"
          aria-label={liked ? "Unlike" : "Like"}
          aria-pressed={liked}
          disabled={heartOff}
          onClick={onHeart}
          className={cn(buttonClass, liked && "text-danger")}
        >
          <span key={pops} data-heart-pop={pops > 0 || undefined} className={cn("inline-flex", pops > 0 && "heart-pop")}>
            <HeartIcon filled={liked} className="size-6" />
          </span>
        </button>
      ) : null}
      <span className="-ml-1 mr-2 text-sm text-muted">{count(likeCount, "like", "likes")}</span>

      {onEchoOpen ? (
        <>
          <button type="button" aria-label="Echo" disabled={gone} onClick={onEchoOpen} className={buttonClass}>
            <EchoIcon className="size-6" />
          </button>
          <button
            type="button"
            aria-label={`Open ${echoLabel}`}
            disabled={gone}
            onClick={onEchoOpen}
            className="press -ml-1 inline-flex min-h-11 items-center rounded-md px-1 text-sm text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed"
          >
            {echoLabel}
          </button>
        </>
      ) : (
        <>
          <Link
            href={`${threadHref}#echoes`}
            aria-label="Echo"
            className={cn(buttonClass, gone && "pointer-events-none text-muted")}
            aria-disabled={gone || undefined}
            tabIndex={gone ? -1 : undefined}
          >
            <EchoIcon className="size-6" />
          </Link>
          <span className="-ml-1 text-sm text-muted">{echoLabel}</span>
        </>
      )}
    </div>
  );
}
