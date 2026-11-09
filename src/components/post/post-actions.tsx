"use client";

import Link from "next/link";
import { EchoIcon, HeartIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { PostRelation } from "@/lib/data/feed";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Spec 0010 AC-6, AC-9, AC-11. The heart and the Echo button with their counts. A reader (mentioned only) gets no
 * heart. A former friend gets one only while their old like stands, so they can take it back.
 */
export function PostActions({
  relation,
  liked,
  likeCount,
  echoCount,
  gone,
  canAddEcho,
  threadHref,
  onHeart,
  onEchoPress,
}: {
  relation: PostRelation;
  liked: boolean;
  likeCount: number;
  echoCount: number;
  gone: boolean;
  /** The Echo button focuses the field when the viewer may add. Otherwise it links to the thread. */
  canAddEcho: boolean;
  threadHref: string;
  onHeart: () => void;
  onEchoPress: () => void;
}) {
  const showHeart = relation === "friend" || (relation === "former_friend" && liked);
  const heartOff = gone;
  const buttonClass =
    "press inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted";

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
          <HeartIcon filled={liked} className="size-6" />
        </button>
      ) : null}
      <span className="-ml-1 mr-2 text-sm text-muted">{count(likeCount, "like", "likes")}</span>

      {canAddEcho && !gone ? (
        <button type="button" aria-label="Echo" onClick={onEchoPress} className={buttonClass}>
          <EchoIcon className="size-6" />
        </button>
      ) : (
        <Link
          href={`${threadHref}#echoes`}
          aria-label="Echo"
          className={cn(buttonClass, gone && "pointer-events-none text-muted")}
          aria-disabled={gone || undefined}
          tabIndex={gone ? -1 : undefined}
        >
          <EchoIcon className="size-6" />
        </Link>
      )}
      <span className="-ml-1 text-sm text-muted">{count(echoCount, "Echo", "Echoes")}</span>
    </div>
  );
}
