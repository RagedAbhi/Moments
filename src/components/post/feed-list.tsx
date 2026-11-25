"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  loadMoreHearthAction,
  type HearthMoreResult,
} from "@/app/actions/hearth";
import type { EchoAdded } from "@/components/echoes/echo-composer";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { groupLabel } from "@/lib/feed-groups";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { EchoPanel } from "./echo-panel";
import { Post, type PostViewer } from "./post";

// False on the server and while hydrating, true afterwards, so the headings appear only once the browser knows
// its own time zone and no post is remounted when they do.
const noopSubscribe = () => () => {};
const useInBrowser = () =>
  useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

/**
 * The feed (spec 0010 AC-2, AC-17, reshaped by spec 0013). The first page comes from the server. In `scroll` mode
 * the next page loads by itself when the person scrolls within about 600px of the bottom. In `button` mode (the
 * "You were mentioned in" section) a "Show more" button asks for it. The list keeps its own set of loaded Moment
 * ids and drops repeats. A failed load stops and shows "Try again", and never retries by itself.
 *
 * With `grouped` the posts sit under Today, Yesterday, This week and month headings (spec 0013 AC-10). It also
 * owns the one Echo panel (AC-9), which stays mounted so a half typed Echo survives closing it.
 */
export function FeedList({
  initialPosts,
  initialCursor,
  viewer,
  loadMore = loadMoreHearthAction,
  mode = "scroll",
  grouped = false,
  highlightId,
}: {
  /** Design test: the Moment you just shared, highlighted for a moment. */
  highlightId?: string;
  initialPosts: FeedPost[];
  initialCursor: string | null;
  viewer: PostViewer;
  loadMore?: (cursor: string) => Promise<HearthMoreResult>;
  mode?: "scroll" | "button";
  grouped?: boolean;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [cursor, setCursor] = useState(initialCursor);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seenInitial, setSeenInitial] = useState(initialPosts);
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const inBrowser = useInBrowser();
  const [now] = useState(() => new Date());

  // The server sent a fresh first page (for example after a Moment was deleted): start again from it.
  if (seenInitial !== initialPosts) {
    setSeenInitial(initialPosts);
    setPosts(initialPosts);
    setCursor(initialCursor);
    setError(null);
  }

  // The Echo panel (spec 0013 AC-9).
  const [panel, setPanel] = useState<{
    id: string;
    open: boolean;
    write: boolean;
    load: number;
  }>({
    id: "",
    open: false,
    write: false,
    load: 0,
  });
  const [echoes, setEchoes] = useState<Record<string, EchoAdded>>({});
  const [goneIds, setGoneIds] = useState<Set<string>>(new Set());
  const panelPost = posts.find((p) => p.id === panel.id) ?? null;

  const markGone = useCallback(
    (id: string) => setGoneIds((s) => (s.has(id) ? s : new Set(s).add(id))),
    [],
  );
  const signedOut = useCallback(() => router.replace("/sign-in"), [router]);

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
      // Drop repeats: a Moment already in the list is never added again.
      setPosts((current) => {
        const have = new Set(current.map((p) => p.id));
        return [...current, ...result.posts.filter((p) => !have.has(p.id))];
      });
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
    if (
      mode !== "scroll" ||
      !cursor ||
      error ||
      typeof IntersectionObserver === "undefined"
    )
      return;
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

  // Headings are extra list items with their own keys, so every post keeps its place in the tree.
  const rows: (
    { kind: "heading"; label: string } | { kind: "post"; post: FeedPost }
  )[] = [];
  let lastLabel = "";
  for (const post of posts) {
    if (grouped && inBrowser) {
      const label = groupLabel(post.sharedAt, now);
      if (label !== lastLabel) {
        rows.push({ kind: "heading", label });
        lastLabel = label;
      }
    }
    rows.push({ kind: "post", post });
  }

  return (
    <div className="flex flex-col gap-8">
      <ul className="flex flex-col gap-10">
        {rows.map((row) =>
          row.kind === "heading" ? (
            <li
              key={`heading-${row.label}`}
              className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mb-5 bg-background py-2 md:top-[calc(4rem+env(safe-area-inset-top))]"
            >
              <h2 className="text-h3 text-muted">{row.label}</h2>
            </li>
          ) : (
            <li key={row.post.id}>
              <Post
                post={row.post}
                viewer={viewer}
                echo={echoes[row.post.id]}
                gone={goneIds.has(row.post.id)}
                highlight={row.post.id === highlightId}
                onOpenEchoes={(write) =>
                  setPanel((p) => ({
                    id: row.post.id,
                    open: true,
                    write,
                    load: p.load + 1,
                  }))
                }
              />
            </li>
          ),
        )}
      </ul>

      {error ? (
        <Banner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => void next()}>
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
        <Button
          variant="secondary"
          busy={loading}
          onClick={() => void next()}
          className="self-center"
        >
          Show more
        </Button>
      ) : null}

      <EchoPanel
        post={panelPost}
        open={panel.open}
        loadKey={panel.load}
        focusField={panel.write}
        onClose={() => setPanel((p) => ({ ...p, open: false }))}
        onAdded={(id, preview) => {
          setEchoes((e) => ({ ...e, [id]: preview }));
          setPanel((p) => ({ ...p, load: p.load + 1 }));
        }}
        onGone={markGone}
        onSignedOut={signedOut}
      />
    </div>
  );
}
