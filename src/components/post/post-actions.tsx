"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Dialog } from "@/components/ui/dialog";
import { EchoIcon, HeartIcon, UsersIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { PostRelation } from "@/lib/data/feed";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

type Person = { id: string; displayName: string };

/**
 * Spec 0010 AC-6, AC-9, AC-11 and spec 0013 AC-7, AC-8, reshaped by spec 0018. The heart, the Echo button and, in the
 * feed, a people button, each with a plain number (the full words are for screen readers). A reader (mentioned
 * only) gets no heart. A former friend gets one only while their old like stands, so they can take it back. The
 * heart pops when it fills. In the feed (`onEchoOpen` given) the Echo icon and the Echo count both open the Echo
 * panel; on the Moment page the Echo icon links to the thread. `people` (the tagged Companions, the author left
 * out) adds the people button, which opens a short list of who is in the Moment.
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
  people,
  viewerId,
  compact = false,
}: {
  /** Design test (album look): smaller icons and counts for the card footer. */
  compact?: boolean;
  relation: PostRelation;
  liked: boolean;
  likeCount: number;
  echoCount: number;
  gone: boolean;
  threadHref: string;
  onHeart: () => void;
  /** Feed only: opens the Echo panel. Without it the Echo icon links to the Moment page thread. */
  onEchoOpen?: () => void;
  /** Feed only: the tagged Companions. With at least one, a people button shows beside the Echo button. */
  people?: Person[];
  viewerId?: string;
}) {
  const showHeart =
    relation === "friend" || (relation === "former_friend" && liked);
  const heartOff = gone;
  const buttonClass =
    "press inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted";
  const countClass = cn(
    "-ml-1 mr-2 font-medium text-muted",
    compact ? "text-xs" : "text-sm",
  );
  const iconClass = compact ? "size-[18px]" : "size-6";

  // The pop plays only when the heart goes from empty to filled, never on first render or when it empties.
  const [seenLiked, setSeenLiked] = useState(liked);
  const [pops, setPops] = useState(0);
  if (seenLiked !== liked) {
    setSeenLiked(liked);
    if (liked) setPops((n) => n + 1);
  }
  const [peopleOpen, setPeopleOpen] = useState(false);

  const echoLabel = count(echoCount, "Echo", "Echoes");

  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
      {showHeart ? (
        <button
          type="button"
          aria-label={liked ? "Unlike" : "Like"}
          aria-pressed={liked}
          disabled={heartOff}
          onClick={onHeart}
          className={cn(buttonClass, liked && "text-accent")}
        >
          <span
            key={pops}
            data-heart-pop={pops > 0 || undefined}
            className={cn(
              "inline-flex",
              pops > 0 && "heart-pop",
              liked && "glow-icon",
            )}
          >
            <HeartIcon filled={liked} className={iconClass} />
          </span>
        </button>
      ) : null}
      <span className={countClass}>
        <span aria-hidden>{likeCount}</span>
        <span className="sr-only">{count(likeCount, "like", "likes")}</span>
      </span>

      {onEchoOpen ? (
        <>
          <button
            type="button"
            aria-label="Echo"
            disabled={gone}
            onClick={onEchoOpen}
            className={buttonClass}
          >
            <EchoIcon className={iconClass} />
          </button>
          <button
            type="button"
            aria-label={`Open ${echoLabel}`}
            disabled={gone}
            onClick={onEchoOpen}
            className="press -ml-1 mr-2 inline-flex min-h-11 items-center rounded-md px-1 text-xs font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed"
          >
            {echoCount}
          </button>
        </>
      ) : (
        <>
          <Link
            href={`${threadHref}#echoes`}
            aria-label="Echo"
            className={cn(
              buttonClass,
              gone && "pointer-events-none text-muted",
            )}
            aria-disabled={gone || undefined}
            tabIndex={gone ? -1 : undefined}
          >
            <EchoIcon className={iconClass} />
          </Link>
          <span className={countClass}>
            <span aria-hidden>{echoCount}</span>
            <span className="sr-only">{echoLabel}</span>
          </span>
        </>
      )}

      {people && people.length > 0 ? (
        <>
          <button
            type="button"
            aria-label={`In this Moment: ${count(people.length, "person", "people")}`}
            onClick={() => setPeopleOpen(true)}
            className={buttonClass}
          >
            <UsersIcon className={iconClass} />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => setPeopleOpen(true)}
            className={cn(
              "press -ml-1 inline-flex min-h-11 items-center rounded-md px-1 font-medium text-muted",
              compact ? "text-xs" : "text-sm",
            )}
          >
            {people.length}
          </button>
          <Dialog
            open={peopleOpen}
            onClose={() => setPeopleOpen(false)}
            title="In this Moment"
          >
            <ul className="flex flex-col">
              {people.map((person) => (
                <li
                  key={person.id}
                  className="flex min-h-14 items-center gap-3"
                >
                  <Avatar {...person} size={36} labelled={false} />
                  <span className="min-w-0 truncate font-medium">
                    {person.id === viewerId ? "You" : person.displayName}
                  </span>
                </li>
              ))}
            </ul>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}
