"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { loadMoreHearthAction } from "@/app/actions/hearth";
import type { EchoAdded } from "@/components/echoes/echo-composer";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExpandIcon,
} from "@/components/ui/icons";
import { Photo } from "@/components/ui/photo";
import { cn } from "@/lib/cn";
import { formatEventDate } from "@/lib/event-date";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES, formerFriendLine } from "@/lib/messages";
import { momentLabel } from "@/lib/moment-label";
import { EchoPanel } from "./echo-panel";
import { MomentFullscreen } from "./moment-fullscreen";
import type { PostViewer } from "./post";
import { PostActions } from "./post-actions";
import { useLike } from "./use-like";

/**
 * Home as a deck of cards: one Moment in the middle, the previous and next ones peeking from the sides, over a warm
 * blur of the middle photo. Swipe (or use the arrows) to move between them, newest shared first; tap the middle card
 * to open it full screen. The next page loads when you are close to the last card.
 */
export function MomentDeck({
  initialPosts,
  initialCursor,
  viewer,
  highlightId,
}: {
  initialPosts: FeedPost[];
  initialCursor: string | null;
  viewer: PostViewer;
  highlightId?: string;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [cursor, setCursor] = useState(initialCursor);
  const [error, setError] = useState<string | null>(null);
  const [seenInitial, setSeenInitial] = useState(initialPosts);
  const [active, setActive] = useState(0);
  const busy = useRef(false);
  const track = useRef<HTMLUListElement>(null);
  const frame = useRef(0);

  // The server sent a fresh first page (for example after a Moment was deleted): start again from it.
  if (seenInitial !== initialPosts) {
    setSeenInitial(initialPosts);
    setPosts(initialPosts);
    setCursor(initialCursor);
    setError(null);
    setActive((i) => Math.min(i, Math.max(0, initialPosts.length - 1)));
  }

  const [panel, setPanel] = useState({
    id: "",
    open: false,
    write: false,
    load: 0,
  });
  const [echoes, setEchoes] = useState<Record<string, EchoAdded>>({});
  const [goneIds, setGoneIds] = useState<Set<string>>(new Set());
  const markGone = useCallback(
    (id: string) => setGoneIds((s) => (s.has(id) ? s : new Set(s).add(id))),
    [],
  );
  const signedOut = useCallback(() => router.replace("/sign-in"), [router]);

  const loadNext = useCallback(async () => {
    if (!cursor || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const result = await loadMoreHearthAction(cursor);
      if (result.status === "signed_out") return signedOut();
      if (result.status === "error") return setError(result.message);
      setPosts((current) => {
        const have = new Set(current.map((p) => p.id));
        return [...current, ...result.posts.filter((p) => !have.has(p.id))];
      });
      setCursor(result.nextCursor);
    } catch {
      setError(MESSAGES.generic);
    } finally {
      busy.current = false;
    }
  }, [cursor, signedOut]);

  useEffect(() => {
    if (error || active < posts.length - 3) return;
    const later = window.setTimeout(() => void loadNext(), 0);
    return () => window.clearTimeout(later);
  }, [active, posts.length, error, loadNext]);

  /** Each card gets `--d`, how far it is from the middle (0 to 1); the stylesheet shrinks, dims and lights by it. */
  const measure = useCallback(() => {
    const el = track.current;
    if (!el || el.clientWidth === 0) return;
    const middle = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let bestDistance = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const slide = child as HTMLElement;
      const distance = Math.abs(
        slide.offsetLeft + slide.offsetWidth / 2 - middle,
      );
      // `--s` is the signed distance from the middle in cards (-1 left, 1 right), `--d` its size.
      const offset = slide.offsetLeft + slide.offsetWidth / 2 - middle;
      const s = Math.max(-1, Math.min(1, offset / (slide.offsetWidth || 1)));
      slide.style.setProperty("--s", String(s));
      slide.style.setProperty("--d", String(Math.abs(s)));
      slide.style.zIndex = Math.abs(s) < 0.5 ? "2" : "1";
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    });
    setActive(best);
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(frame.current);
    };
  }, [measure, posts.length]);

  const goTo = useCallback((i: number) => {
    const el = track.current;
    const slide = el?.children[i] as HTMLElement | undefined;
    if (!el || !slide) return;
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    el.scrollTo?.({
      left: slide.offsetLeft - (el.clientWidth - slide.offsetWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
    setActive(i);
  }, []);

  const panelPost = posts.find((p) => p.id === panel.id) ?? null;

  return (
    <div className="moment-deck">
      <Ambient posts={posts} active={active} />
      <div className="deck-stage">
        <ul
          ref={track}
          aria-label="Moments"
          tabIndex={0}
          onScroll={() => {
            cancelAnimationFrame(frame.current);
            frame.current = requestAnimationFrame(measure);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            goTo(active + (event.key === "ArrowLeft" ? -1 : 1));
          }}
          className="deck-track"
        >
          {posts.map((post, i) => (
            <li
              key={post.id}
              className="deck-slide"
              style={
                {
                  "--d": i === active ? 0 : 1,
                  "--s": Math.sign(i - active),
                  zIndex: i === active ? 2 : 1,
                } as CSSProperties
              }
            >
              <DeckCard
                post={post}
                viewer={viewer}
                active={i === active}
                echo={echoes[post.id]}
                gone={goneIds.has(post.id)}
                highlight={post.id === highlightId}
                onSelect={() => goTo(i)}
                onGone={() => markGone(post.id)}
                onOpenEchoes={() =>
                  setPanel((p) => ({
                    id: post.id,
                    open: true,
                    write: false,
                    load: p.load + 1,
                  }))
                }
              />
            </li>
          ))}
        </ul>
        {active > 0 ? (
          <button
            type="button"
            aria-label="Previous Moment"
            onClick={() => goTo(active - 1)}
            className={arrow("deck-arrow-prev")}
          >
            <ChevronLeftIcon />
          </button>
        ) : null}
        {active < posts.length - 1 ? (
          <button
            type="button"
            aria-label="Next Moment"
            onClick={() => goTo(active + 1)}
            className={arrow("deck-arrow-next")}
          >
            <ChevronRightIcon />
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="mx-auto max-w-narrow px-4">
          <Banner
            tone="danger"
            action={
              <Button variant="secondary" onClick={() => void loadNext()}>
                Try again
              </Button>
            }
          >
            {error}
          </Banner>
        </div>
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

/**
 * The light in the room: a soft, blurred wash of the middle Moment's cover over the whole screen, which fades from one
 * Moment to the next. Only the neighbours are kept in the page. Drawn small and scaled up, so the blur stays cheap.
 */
function Ambient({ posts, active }: { posts: FeedPost[]; active: number }) {
  return (
    <div aria-hidden className="deck-ambient">
      {posts.map((post, i) =>
        Math.abs(i - active) > 1 ? null : (
          <span
            key={post.id}
            data-on={i === active || undefined}
            className={post.photos[0]?.url ? undefined : "deck-nophoto"}
            style={
              post.photos[0]?.url
                ? { backgroundImage: `url("${post.photos[0].url}")` }
                : undefined
            }
          />
        ),
      )}
    </div>
  );
}

const arrow = (side: string) =>
  cn(
    "press glass-strong absolute top-[45%] z-10 hidden size-12 items-center justify-center rounded-full md:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    side,
  );

function DeckCard({
  post,
  viewer,
  active,
  echo,
  gone: goneOutside,
  highlight,
  onSelect,
  onGone,
  onOpenEchoes,
}: {
  post: FeedPost;
  viewer: PostViewer;
  active: boolean;
  echo?: EchoAdded;
  gone: boolean;
  highlight: boolean;
  onSelect: () => void;
  onGone: () => void;
  onOpenEchoes: () => void;
}) {
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLElement>(null);
  const [flash] = useState(highlight);
  const like = useLike({
    momentId: post.id,
    viewer,
    authorName: post.author.displayName,
    initial: post.likedBy,
    onGone,
  });
  const isAuthor = post.author.id === viewer.id;
  const authorName = isAuthor ? viewer.displayName : post.author.displayName;
  const label = momentLabel(post.title, post.eventDate);
  const echoCount = echo?.echoCount ?? post.echoCount;
  const canLike = post.relation === "friend" && !goneOutside;
  const cover = post.photos[0];
  const notice =
    like.error ??
    (goneOutside
      ? MESSAGES.momentGone
      : post.relation === "former_friend"
        ? formerFriendLine(post.author.displayName)
        : null);
  const heart = () => like.setWanted(!like.liked);

  // "21 Nov 2026": the card has little room, so month names are cut to three letters.
  const shortDate = formatEventDate(post.eventDate).replace(
    /[A-Z][a-z]{3,}/,
    (month) => month.slice(0, 3),
  );

  return (
    <>
      <article
        ref={card}
        aria-label={label}
        // While open, the photo has left its card for the full screen.
        style={open ? { visibility: "hidden" } : undefined}
        data-post-id={post.id}
        className={cn("deck-card", flash && "post-highlight")}
        data-active={active || undefined}
        // A card at the side only comes to the middle; its own buttons wait until it is there.
        onClickCapture={(event) => {
          if (active) return;
          event.preventDefault();
          event.stopPropagation();
          onSelect();
        }}
      >
        <button
          type="button"
          aria-label={`Open ${label} full screen`}
          onClick={() => setOpen(true)}
          className="deck-open absolute inset-0 overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"
        >
          {cover?.url ? (
            <Photo src={cover.url} alt="" fit="fill" seed={cover.id} />
          ) : (
            <span className="deck-nophoto block size-full" />
          )}
        </button>
        <div aria-hidden className="deck-shade" />

        <div className="pointer-events-none relative flex items-start gap-3 px-4 pt-4">
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-3 break-words text-[1.75rem] font-medium leading-[1.12] tracking-tight">
              {label}
            </h3>
            <p className="mt-1.5 truncate text-xs opacity-75">
              {post.title.trim() ? shortDate : null}
              {post.title.trim() && post.place ? " · " : null}
              {post.place}
            </p>
          </div>
          {post.photos.length > 1 ? (
            <p className="shrink-0 pt-1 text-xs tabular-nums opacity-70">
              <span aria-hidden>
                ({String(post.photos.length).padStart(2, "0")})
              </span>
              <span className="sr-only">{post.photos.length} photos</span>
            </p>
          ) : null}
        </div>

        <div className="deck-info pointer-events-none relative mt-auto flex flex-col gap-1 px-4 pb-4">
          {post.story ? (
            <p
              className={cn(
                "break-words text-sm leading-snug opacity-85",
                cover ? "line-clamp-2" : "line-clamp-6",
              )}
            >
              {post.story}
            </p>
          ) : null}
          {like.error || goneOutside ? (
            <p role="alert" className="text-xs font-semibold">
              {notice}
            </p>
          ) : null}
          <div className="deck-actions pointer-events-auto -ml-3 self-start">
            <PostActions
              relation={post.relation}
              liked={like.liked}
              likeCount={like.likedBy.length}
              echoCount={echoCount}
              gone={goneOutside}
              threadHref={post.href}
              onHeart={heart}
              onEchoOpen={onOpenEchoes}
              people={post.companions}
              viewerId={viewer.id}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-sm">
              <Avatar {...post.author} size={28} labelled={false} />
              <span className="truncate">
                <span className="opacity-65">by </span>
                {authorName}
              </span>
            </p>
            <button
              type="button"
              aria-label="Open"
              onClick={() => setOpen(true)}
              className="deck-go press pointer-events-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&>svg]:size-4"
            >
              <ExpandIcon />
            </button>
          </div>
        </div>
      </article>

      {open ? (
        <MomentFullscreen
          post={post}
          viewerId={viewer.id}
          authorName={authorName}
          isAuthor={isAuthor}
          liked={like.liked}
          likedBy={like.likedBy}
          echoCount={echoCount}
          latestEchoes={echo?.latestEchoes ?? post.latestEchoes}
          gone={goneOutside}
          notice={notice}
          getOrigin={() => card.current?.getBoundingClientRect() ?? null}
          onHeart={heart}
          onLike={() => {
            if (canLike) like.setWanted(true);
          }}
          onEchoes={onOpenEchoes}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
