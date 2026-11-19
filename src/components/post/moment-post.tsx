"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { EchoComposer } from "@/components/echoes/echo-composer";
import { PhotoViewer } from "@/components/moments/moment-photos";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { Post, type PostViewer } from "./post";

/**
 * The Moment page's post (spec 0010 AC-16): the same post as the feed with the full story, the "Open photos"
 * button and the full screen viewer. The thread comes from the server below it. The sticky "Add an Echo" bar is
 * the same field as the feed's. After a share the page refreshes so the thread and the counts come from the server.
 * `children` sits between the post and the bar (the Echo thread).
 */
export function MomentPost({
  post,
  viewer,
  children,
}: {
  post: FeedPost;
  viewer: PostViewer;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<number | null>(null);
  const [gone, setGone] = useState(false);

  return (
    <>
      <Post
        post={post}
        viewer={viewer}
        variant="page"
        onExpand={(i) => setOpen(i)}
      />
      <PhotoViewer
        momentId={post.id}
        photos={post.photos}
        index={open}
        onIndex={setOpen}
      />
      {children}
      {post.relation === "friend" && !post.echoFull && !gone ? (
        <EchoComposer
          momentId={post.id}
          authorName={post.author.displayName}
          variant="sticky"
          onAdded={() => router.refresh()}
          onGone={() => setGone(true)}
        />
      ) : null}
      {gone ? (
        <p className="text-sm text-danger">{MESSAGES.momentGone}</p>
      ) : null}
    </>
  );
}
