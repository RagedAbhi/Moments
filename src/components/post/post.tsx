"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { EchoAdded } from "@/components/echoes/echo-composer";
import { Avatar } from "@/components/ui/avatar";
import { CalendarIcon, PinIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { LIMITS } from "@/lib/data/rules";
import { formatEventDate } from "@/lib/event-date";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES, formerFriendLine } from "@/lib/messages";
import { relativeTime } from "@/lib/notification-text";
import { momentLabel } from "@/lib/moment-label";
import { LikedBy } from "./liked-by";
import { PostActions } from "./post-actions";
import { PostCarousel } from "./post-carousel";
import { PostMenu } from "./post-menu";
import { PostMosaic } from "./post-mosaic";
import { useLike } from "./use-like";

export type PostViewer = { id: string; displayName: string };

/** Spec 0013 AC-4: the story cut to 2 lines in the feed, in full on the Moment page. A simple length rule. */
export function isLongStory(story?: string): boolean {
  return (story?.length ?? 0) > 120 || (story?.split("\n").length ?? 0) > 2;
}

function PostCaption({
  post,
  variant,
  part = "both",
}: {
  post: FeedPost;
  variant: "feed" | "page";
  /** The Moment page puts the author line between the title and the story, so it asks for them one at a time. */
  part?: "both" | "title" | "story";
}) {
  const Heading = variant === "feed" ? "h3" : "h2";
  const hasTitle = post.title.trim() !== "";
  return (
    <div className="flex flex-col gap-1">
      {part === "story" ? null : hasTitle ? (
        <Heading
          className={
            variant === "page"
              ? "font-serif text-h2 font-medium"
              : "font-serif text-h3 font-medium"
          }
        >
          {variant === "page" ? (
            post.title
          ) : (
            <Link href={post.href}>{post.title}</Link>
          )}
        </Heading>
      ) : variant === "page" ? (
        // Spec 0014 AC-4: an untitled Moment keeps a heading for screen readers only.
        <h2 className="sr-only">{momentLabel(post.title, post.eventDate)}</h2>
      ) : null}
      {part === "title" ? null : post.story ? (
        variant === "feed" ? (
          <Link
            href={post.href}
            className="line-clamp-2 whitespace-pre-line break-words"
          >
            {post.story}
          </Link>
        ) : (
          <p className="whitespace-pre-line break-words">{post.story}</p>
        )
      ) : null}
      {variant === "feed" && isLongStory(post.story) ? (
        <Link
          href={post.href}
          className="inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4"
        >
          more
        </Link>
      ) : null}
    </div>
  );
}

/** A Moment with no photos: its words are the picture. The title and story are set in serif, with no box. */
function TextCard({
  post,
  variant,
}: {
  post: FeedPost;
  variant: "feed" | "page";
}) {
  const Heading = variant === "feed" ? "h3" : "h2";
  const hasTitle = post.title.trim() !== "";
  const long =
    (post.story?.length ?? 0) > 240 ||
    (post.story?.split("\n").length ?? 0) > 6;
  return (
    <div className="px-4 sm:px-0">
      <div className="flex flex-col gap-2">
        {hasTitle ? (
          <Heading className="font-serif text-h3 font-medium">
            {variant === "feed" ? (
              <Link href={post.href}>{post.title}</Link>
            ) : (
              post.title
            )}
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
          <Link
            href={post.href}
            className="inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4"
          >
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
  const router = useRouter();
  const [goneHere, setGone] = useState(false);
  const gone = goneHere || goneOutside;
  const [echoCountState, setEchoCount] = useState(post.echoCount);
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
    like.reset(post.likedBy);
  }

  const echoCount = echo?.echoCount ?? echoCountState;
  const isAuthor = post.author.id === viewer.id;
  const authorName = isAuthor ? "You" : post.author.displayName;
  const canLike = post.relation === "friend" && !gone;
  const full = post.echoFull || echoCount >= LIMITS.echoesPerMomentMax;
  const mayAdd = post.relation === "friend" && !full && !gone;
  const label = momentLabel(post.title, post.eventDate);
  const textOnly = post.photos.length === 0;
  const feed = variant === "feed";
  const mosaic = feed && post.photos.length >= 2;

  const media = textOnly ? (
    <TextCard post={post} variant={variant} />
  ) : mosaic ? (
    <PostMosaic photos={post.photos} href={post.href} title={label} />
  ) : (
    // A single photo sits inside the side margins with rounded corners. On the Moment page a strip of thumbnails follows.
    <div className="px-4 sm:px-0 [&>*]:rounded-2xl">
      <PostCarousel
        photos={post.photos}
        seed={post.id}
        title={label}
        canLike={canLike}
        onDoubleTap={() => like.setWanted(true)}
        onExpand={onExpand}
        onOpen={feed ? () => router.push(post.href) : undefined}
        thumbs={!feed}
      />
    </div>
  );

  return (
    <article aria-label={label} className="flex flex-col gap-3">
      {feed ? (
        <header className="flex items-center gap-3 px-4 sm:px-0">
          <Avatar {...post.author} size={feed ? 48 : 36} labelled={false} />
          <div className="min-w-0 flex-1">
            <p className="truncate">
              <Link href={post.href} className="font-semibold">
                {authorName}
              </Link>
            </p>
            <p className="truncate text-sm text-muted">
              <Link href={post.href}>
                {feed ? (
                  // Time ago needs the viewer's clock, so the browser corrects the server's text.
                  <time dateTime={post.sharedAt} suppressHydrationWarning>
                    {relativeTime(post.sharedAt)}
                  </time>
                ) : (
                  formatEventDate(post.eventDate)
                )}
                {post.place ? ` · ${post.place}` : ""}
              </Link>
            </p>
          </div>
          {feed ? (
            <PostMenu
              id={post.id}
              title={label}
              href={post.href}
              isAuthor={isAuthor}
            />
          ) : null}
        </header>
      ) : null}

      {/* In the feed the words come first and the photos after, as in the Figma. On the Moment page the photo leads. */}
      {feed && !textOnly ? (
        <div className="px-4 sm:px-0">
          <PostCaption post={post} variant={variant} />
        </div>
      ) : null}
      {media}

      {feed ? null : (
        <div className="flex flex-col gap-2 px-4 sm:px-0">
          {textOnly ? null : (
            <PostCaption post={post} variant={variant} part="title" />
          )}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <Avatar {...post.author} size={28} labelled={false} />
            <span>
              by{" "}
              <span className="font-medium text-foreground">{authorName}</span>{" "}
              · {formatEventDate(post.eventDate)}
            </span>
          </p>
          {post.place ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <PinIcon aria-hidden className="size-4 shrink-0" />
              {post.place}
            </p>
          ) : null}
          {textOnly ? null : (
            <PostCaption post={post} variant={variant} part="story" />
          )}
        </div>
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
          onEchoOpen={
            feed && onOpenEchoes ? () => onOpenEchoes(mayAdd) : undefined
          }
          people={feed ? post.companions : undefined}
          viewerId={viewer.id}
        />
        <LikedBy likedBy={like.likedBy} viewerId={viewer.id} />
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

        {feed ? (
          <>
            {post.relation === "former_friend" ? (
              <p className="text-sm text-muted">
                {formerFriendLine(post.author.displayName)}
              </p>
            ) : post.relation === "friend" && full ? (
              <p className="text-sm text-muted">{MESSAGES.echoFull}</p>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="inline-flex min-h-9 items-center gap-2 rounded-full bg-raised px-3 text-sm">
                <CalendarIcon aria-hidden className="size-4 text-muted" />
                {formatEventDate(post.eventDate)}
              </span>
              {post.place ? (
                <span className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-full bg-raised px-3 text-sm">
                  <PinIcon aria-hidden className="size-4 shrink-0 text-muted" />
                  <span className="truncate">{post.place}</span>
                </span>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </article>
  );
}
