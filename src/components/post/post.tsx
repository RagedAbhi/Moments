"use client";

import Link from "next/link";
import { useState } from "react";
import type { EchoAdded } from "@/components/echoes/echo-composer";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { LIMITS } from "@/lib/data/rules";
import { formatEventDate } from "@/lib/event-date";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES, formerFriendLine } from "@/lib/messages";
import { momentLabel } from "@/lib/moment-label";
import { withLine } from "@/lib/with-line";
import { EchoPreviewList } from "./echo-preview-list";
import { LikedBy } from "./liked-by";
import { PostActions } from "./post-actions";
import { PostCarousel } from "./post-carousel";
import { PostMenu } from "./post-menu";
import { useLike } from "./use-like";

export type PostViewer = { id: string; displayName: string };

/** Spec 0013 AC-4: the story cut to 2 lines in the feed, in full on the Moment page. A simple length rule. */
export function isLongStory(story?: string): boolean {
  return (story?.length ?? 0) > 120 || (story?.split("\n").length ?? 0) > 2;
}

function PostCaption({ post, variant }: { post: FeedPost; variant: "feed" | "page" }) {
  const Heading = variant === "feed" ? "h3" : "h2";
  const hasTitle = post.title.trim() !== "";
  return (
    <div className="flex flex-col gap-1">
      {hasTitle ? (
        <Heading className="font-serif text-h3 font-medium">
          <Link href={post.href}>{post.title}</Link>
        </Heading>
      ) : variant === "page" ? (
        // Spec 0014 AC-4: an untitled Moment keeps a heading for screen readers only.
        <h2 className="sr-only">{momentLabel(post.title, post.eventDate)}</h2>
      ) : null}
      {post.story ? (
        <p className={variant === "feed" ? "line-clamp-2 whitespace-pre-line break-words" : "whitespace-pre-line break-words"}>
          {post.story}
        </p>
      ) : null}
      {variant === "feed" && isLongStory(post.story) ? (
        <Link href={post.href} className="inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4">
          more
        </Link>
      ) : null}
    </div>
  );
}

/** A Moment with no photos: its words are the picture. The title and story are set in serif, with no box. */
function TextCard({ post, variant }: { post: FeedPost; variant: "feed" | "page" }) {
  const Heading = variant === "feed" ? "h3" : "h2";
  const hasTitle = post.title.trim() !== "";
  const long = (post.story?.length ?? 0) > 240 || (post.story?.split("\n").length ?? 0) > 6;
  return (
    <div className="px-4 sm:px-0">
      <div className="flex flex-col gap-2">
        {hasTitle ? (
          <Heading className="font-serif text-h3 font-medium">
            {variant === "feed" ? <Link href={post.href}>{post.title}</Link> : post.title}
          </Heading>
        ) : variant === "page" ? (
          <h2 className="sr-only">{momentLabel(post.title, post.eventDate)}</h2>
        ) : null}
        {post.story ? (
          <p
            className={cn(
              "whitespace-pre-line break-words font-serif text-lg leading-relaxed",
              variant === "feed" && "line-clamp-6",
            )}
          >
            {post.story}
          </p>
        ) : null}
        {variant === "feed" && long ? (
          <Link href={post.href} className="inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4">
            more
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/**
 * One post (spec 0010 AC-3 to AC-12, reshaped by spec 0013 AC-2 to AC-9). In the feed the Echo icon, the Echo count
 * and the "Add an Echo" row open the feed's Echo panel (`onOpenEchoes`); the inline Echo field is gone. On the
 * Moment page (`variant="page"`) the page supplies the sticky field itself and tells this post about a new Echo
 * through `serverPost` changing (a refresh), so the counts always come from the server.
 */
export function Post({
  post,
  viewer,
  variant = "feed",
  onExpand,
  onOpenEchoes,
  echo,
  gone: goneOutside = false,
}: {
  post: FeedPost;
  viewer: PostViewer;
  variant?: "feed" | "page";
  /** Moment page only: opens the full screen viewer at this photo. */
  onExpand?: (index: number) => void;
  /** Feed only: opens the Echo panel for this post. `write` is true when it should focus the field. */
  onOpenEchoes?: (write: boolean) => void;
  /** Feed only: the count and previews after an Echo was added in the panel. */
  echo?: EchoAdded;
  /** Feed only: the panel found the Moment gone. */
  gone?: boolean;
}) {
  const [goneHere, setGone] = useState(false);
  const gone = goneHere || goneOutside;
  const [echoCountState, setEchoCount] = useState(post.echoCount);
  const [latestState, setLatest] = useState(post.latestEchoes);
  const [seen, setSeen] = useState(post);

  const like = useLike({
    momentId: post.id,
    viewer,
    authorName: post.author.displayName,
    initial: post.likedBy,
    onGone: () => setGone(true),
  });

  // A refresh from the server (Moment page) hands in a new post: take its numbers.
  if (seen !== post) {
    setSeen(post);
    setEchoCount(post.echoCount);
    setLatest(post.latestEchoes);
    like.reset(post.likedBy);
  }

  const echoCount = echo?.echoCount ?? echoCountState;
  const latest = echo?.latestEchoes ?? latestState;
  const isAuthor = post.author.id === viewer.id;
  const authorName = isAuthor ? "You" : post.author.displayName;
  const canLike = post.relation === "friend" && !gone;
  const full = post.echoFull || echoCount >= LIMITS.echoesPerMomentMax;
  const mayAdd = post.relation === "friend" && !full && !gone;
  const label = momentLabel(post.title, post.eventDate);
  const textOnly = post.photos.length === 0;
  const withText = variant === "feed" ? withLine(post.companions, viewer.id) : null;

  return (
    <article aria-label={label} className="flex flex-col gap-3">
      <header className="flex items-center gap-3 px-4 sm:px-0">
        <Avatar {...post.author} size={36} labelled={false} />
        <div className="min-w-0 flex-1">
          <p className="truncate">
            <Link href={post.href} className="font-semibold">
              {authorName}
            </Link>
            {withText ? <span className="text-sm text-muted"> {withText}</span> : null}
          </p>
          <p className="truncate text-sm text-muted">
            <Link href={post.href}>
              {formatEventDate(post.eventDate)}
              {post.place ? ` · ${post.place}` : ""}
            </Link>
          </p>
        </div>
        {variant === "feed" ? (
          <PostMenu id={post.id} title={label} href={post.href} isAuthor={isAuthor} />
        ) : null}
      </header>

      {textOnly ? (
        <TextCard post={post} variant={variant} />
      ) : (
        <PostCarousel
          photos={post.photos}
          seed={post.id}
          title={label}
          canLike={canLike}
          onDoubleTap={() => like.setWanted(true)}
          onExpand={onExpand}
        />
      )}

      <div className="flex flex-col gap-1 px-4 sm:px-0">
        <PostActions
          relation={post.relation}
          liked={like.liked}
          likeCount={like.likedBy.length}
          echoCount={echoCount}
          gone={gone}
          threadHref={post.href}
          onHeart={() => like.setWanted(!like.liked)}
          onEchoOpen={variant === "feed" && onOpenEchoes ? () => onOpenEchoes(mayAdd) : undefined}
        />
        <LikedBy likedBy={like.likedBy} viewerId={viewer.id} />
        {textOnly ? null : <PostCaption post={post} variant={variant} />}
        {like.error ? (
          <p role="alert" className="text-sm text-danger">
            {like.error}
          </p>
        ) : null}
        {gone ? (
          <p role="alert" className="text-sm text-danger">
            {MESSAGES.momentGone}
          </p>
        ) : null}

        {variant === "feed" ? (
          <>
            <EchoPreviewList echoes={latest} echoCount={echoCount} href={post.href} viewerId={viewer.id} />
            {mayAdd && onOpenEchoes ? (
              <button
                type="button"
                onClick={() => onOpenEchoes(true)}
                className="press inline-flex min-h-11 items-center self-start rounded-md text-sm text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Add an Echo
              </button>
            ) : post.relation === "former_friend" ? (
              <p className="text-sm text-muted">{formerFriendLine(post.author.displayName)}</p>
            ) : post.relation === "friend" && full ? (
              <p className="text-sm text-muted">{MESSAGES.echoFull}</p>
            ) : null}
          </>
        ) : null}
      </div>
    </article>
  );
}
