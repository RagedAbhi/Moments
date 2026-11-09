"use client";

import Link from "next/link";
import { useState } from "react";
import { EchoComposer, type EchoAdded } from "@/components/echoes/echo-composer";
import { Avatar } from "@/components/ui/avatar";
import { formatEventDate } from "@/lib/event-date";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES, formerFriendLine } from "@/lib/messages";
import { EchoPreviewList } from "./echo-preview-list";
import { LikedBy } from "./liked-by";
import { PostActions } from "./post-actions";
import { PostCarousel } from "./post-carousel";
import { useLike } from "./use-like";

export type PostViewer = { id: string; displayName: string };

/** Spec 0010 AC-3: the story cut to 3 lines in the feed, in full on the Moment page. */
function PostCaption({ post, variant }: { post: FeedPost; variant: "feed" | "page" }) {
  const long = (post.story?.length ?? 0) > 180 || (post.story?.split("\n").length ?? 0) > 3;
  return (
    <div className="flex flex-col gap-1">
      <p>
        <Link href={post.href} className="font-semibold">
          {post.title}
        </Link>
      </p>
      {post.story ? (
        <p className={variant === "feed" ? "line-clamp-3 whitespace-pre-line break-words" : "whitespace-pre-line break-words"}>
          {post.story}
        </p>
      ) : null}
      {variant === "feed" && long ? (
        <Link href={post.href} className="inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4">
          more
        </Link>
      ) : null}
    </div>
  );
}

/**
 * One post (spec 0010 AC-3 to AC-12). In the feed it also holds the quick Echo field. On the Moment page
 * (`variant="page"`) the page supplies the sticky field itself and tells this post about a new Echo through
 * `serverPost` changing (a refresh), so the counts always come from the server.
 */
export function Post({
  post,
  viewer,
  variant = "feed",
  onExpand,
}: {
  post: FeedPost;
  viewer: PostViewer;
  variant?: "feed" | "page";
  /** Moment page only: opens the full screen viewer at this photo. */
  onExpand?: (index: number) => void;
}) {
  const [gone, setGone] = useState(false);
  const [echoCount, setEchoCount] = useState(post.echoCount);
  const [latest, setLatest] = useState(post.latestEchoes);
  const [focusToken, setFocusToken] = useState(0);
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

  const authorName = post.author.id === viewer.id ? "You" : post.author.displayName;
  const mayAdd = post.relation === "friend" && !post.echoFull;
  const canLike = post.relation === "friend" && !gone;

  const added = (preview: EchoAdded) => {
    setEchoCount(preview.echoCount);
    setLatest(preview.latestEchoes);
  };

  return (
    <article aria-label={post.title} className="flex flex-col gap-2">
      <header className="flex items-center gap-3 px-4 sm:px-0">
        <Avatar {...post.author} size={36} labelled={false} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            <Link href={post.href}>{authorName}</Link>
          </p>
          <p className="truncate text-sm text-muted">
            <Link href={post.href}>
              {formatEventDate(post.eventDate)}
              {post.place ? ` · ${post.place}` : ""}
            </Link>
          </p>
        </div>
      </header>

      <PostCarousel
        photos={post.photos}
        seed={post.id}
        title={post.title}
        canLike={canLike}
        onDoubleTap={() => like.setWanted(true)}
        onExpand={onExpand}
      />

      <div className="flex flex-col gap-1 px-4 sm:px-0">
        <PostActions
          relation={post.relation}
          liked={like.liked}
          likeCount={like.likedBy.length}
          echoCount={echoCount}
          gone={gone}
          canAddEcho={variant === "feed" && mayAdd}
          threadHref={post.href}
          onHeart={() => like.setWanted(!like.liked)}
          onEchoPress={() => setFocusToken((n) => n + 1)}
        />
        <LikedBy likedBy={like.likedBy} viewerId={viewer.id} />
        <PostCaption post={post} variant={variant} />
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
            {post.relation === "friend" && !post.echoFull && !gone ? (
              <EchoComposer
                momentId={post.id}
                authorName={post.author.displayName}
                variant="inline"
                onAdded={added}
                onGone={() => setGone(true)}
                focusToken={focusToken}
              />
            ) : post.relation === "former_friend" ? (
              <p className="text-sm text-muted">{formerFriendLine(post.author.displayName)}</p>
            ) : post.relation === "friend" && post.echoFull ? (
              <p className="text-sm text-muted">{MESSAGES.echoFull}</p>
            ) : null}
          </>
        ) : null}
      </div>
    </article>
  );
}
