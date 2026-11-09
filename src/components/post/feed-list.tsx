"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadMoreHearthAction, type HearthMoreResult } from "@/app/actions/hearth";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { Post, type PostViewer } from "./post";

/**
 * The feed (spec 0010 AC-2, AC-17). The first page comes from the server. In `scroll` mode the next page loads
 * by itself when the person scrolls within about 600px of the bottom. In `button` mode (the "You were mentioned in"
 * section) a "Show more" button asks for it. The list keeps its own set of loaded Moment ids and drops repeats.
 * A failed load stops and shows "Try again", and never retries by itself.
 */
export function FeedList({
  initialPosts,
  initialCursor,
  viewer,
  loadMore = loadMoreHearthAction,
  mode = "scroll",
}: {
  initialPosts: FeedPost[];
  initialCursor: string | null;
  viewer: PostViewer;
  loadMore?: (cursor: string) => Promise<HearthMoreResult>;
  mode?: "scroll" | "button";
}) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [cursor, setCursor] = useState(initialCursor);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const ids = useRef(new Set(initialPosts.map((p) => p.id)));
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const next = useCallback(async () => {
    if (!cursor || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const result = await loadMore(cursor);
      if (result.status === "signed_out") {
        router.replace("/sign-in");
        return;
      }
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      const fresh = result.posts.filter((p) => !ids.current.has(p.id));
      fresh.forEach((p) => ids.current.add(p.id));
      setPosts((current) => [...current, ...fresh]);
      setCursor(result.nextCursor);
    } catch {
      setError(MESSAGES.generic);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [cursor, loadMore, router]);

  // Scroll mode: watch a marker below the last post. Stops while an error is showing.
  useEffect(() => {
    if (mode !== "scroll" || !cursor || error || typeof IntersectionObserver === "undefined") return;
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void next();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [mode, cursor, error, next, posts.length]);

  return (
    <div className="flex flex-col gap-8">
      <ul className="flex flex-col gap-8">
        {posts.map((post) => (
          <li key={post.id}>
            <Post post={post} viewer={viewer} />
          </li>
        ))}
      </ul>

      {error ? (
        <Banner
          tone="danger"
          action={
            <Button variant="quiet" onClick={() => void next()}>
              Try again
            </Button>
          }
        >
          {error}
        </Banner>
      ) : null}

      {mode === "scroll" ? (
        <>
          <div ref={sentinel} aria-hidden="true" />
          {loading ? (
            <p role="status" className="text-center text-sm text-muted">
              {MESSAGES.feedLoading}
            </p>
          ) : !cursor && posts.length > 0 ? (
            <p className="text-center text-sm text-muted">{MESSAGES.feedEnd}</p>
          ) : null}
        </>
      ) : cursor ? (
        <Button variant="quiet" busy={loading} onClick={() => void next()} className="self-center">
          Show more
        </Button>
      ) : null}
    </div>
  );
}
