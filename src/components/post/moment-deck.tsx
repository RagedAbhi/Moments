"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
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
 * Home as a deck of cards: one Moment in the middle, the previous and next ones peeking from the sides, over a grey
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
    if (!el || el.clientHeight === 0) return;
    const middle = el.scrollTop + el.clientHeight / 2;
    let best = 0;
    let bestDistance = Infinity;
    Array.from(el.children).forEach((child, i) => {
      const slide = child as HTMLElement;
      const offset = slide.offsetTop + slide.offsetHeight / 2 - middle;
      const distance = Math.abs(offset);
      // `--s` is the signed distance from the middle in cards (-1 above, 1 below), `--d` its size.
      const s = Math.max(-1, Math.min(1, offset / (slide.offsetHeight || 1)));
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

  const activeAccent = posts[active]?.accent;
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (activeAccent) {
      root.setProperty("--home-accent-dark", activeAccent.dark);
      root.setProperty("--home-accent-light", activeAccent.light);
    } else {
      root.removeProperty("--home-accent-dark");
      root.removeProperty("--home-accent-light");
    }
    return () => {
      root.removeProperty("--home-accent-dark");
      root.removeProperty("--home-accent-light");
    };
  }, [activeAccent]);

  const goTo = useCallback((i: number) => {
    const el = track.current;
    const slide = el?.children[i] as HTMLElement | undefined;
    if (!el || !slide) return;
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    el.scrollTo?.({
      top: slide.offsetTop - (el.clientHeight - slide.offsetHeight) / 2,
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
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            goTo(active + (event.key === "ArrowUp" ? -1 : 1));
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
            <ChevronLeftIcon className="rotate-90" />
          </button>
        ) : null}
        {active < posts.length - 1 ? (
          <button
            type="button"
            aria-label="Next Moment"
            onClick={() => goTo(active + 1)}
            className={arrow("deck-arrow-next")}
          >
            <ChevronRightIcon className="rotate-90" />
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
    "press glass-strong absolute z-10 hidden size-12 items-center justify-center rounded-full md:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    side,
  );

/**
 * The middle of a card with no photos, laid out like a message card: a quote mark, the words large and centred, then
 * the title and the date. Longer words are set smaller so more of them fit.
 */
function MessageWords({
  title,
  story,
  line,
}: {
  title: string;
  story: string;
  line: string;
}) {
  const words = story || title;
  return (
    <div className="pointer-events-none relative flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-hidden px-6 pt-6 pb-3 text-center">
      <span
        aria-hidden
        className="h-7 font-serif text-6xl leading-none opacity-35"
      >
        &ldquo;
      </span>
      <p
        className={cn(
          "whitespace-pre-line break-words font-serif italic text-balance",
          words.length <= 60
            ? "line-clamp-5 text-[1.75rem] leading-[1.25]"
            : words.length <= 160
              ? "line-clamp-6 text-[1.375rem] leading-[1.35]"
              : "line-clamp-[8] text-lg leading-[1.45]",
        )}
      >
        {words}
      </p>
      <span aria-hidden className="h-px w-8 shrink-0 bg-current opacity-30" />
      <div className="flex shrink-0 flex-col gap-1">
        {/* With no story the title is already the words above, so it is only read out. */}
        <h3
          className={cn(
            "line-clamp-2 break-words text-sm font-semibold",
            !story && "sr-only",
          )}
        >
          {title}
        </h3>
        {line ? <p className="text-xs opacity-65">{line}</p> : null}
      </div>
    </div>
  );
}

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
  // With no photos the card is a message card: the words themselves sit in the middle.
  const wordsOnly = post.photos.length === 0;
  const story = post.story?.trim() ?? "";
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
        className={cn(
          "deck-card",
          wordsOnly && "deck-message",
          flash && "post-highlight",
        )}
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
          ) : wordsOnly ? null : (
            <span className="deck-nophoto block size-full" />
          )}
        </button>
        {wordsOnly ? (
          <MessageWords
            title={label}
            story={story}
            line={[post.title.trim() ? shortDate : null, post.place]
              .filter(Boolean)
              .join(" · ")}
          />
        ) : (
          <div aria-hidden className="deck-shade" />
        )}

        {wordsOnly ? null : (
          <div className="pointer-events-none relative flex items-start gap-3 px-4 pt-4 [text-shadow:0_1px_10px_rgb(0_0_0/0.85)]">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[clamp(1rem,3.8vw,1.1875rem)] font-semibold leading-tight tracking-tight text-white">
                {label}
              </h3>
              {(post.title.trim() && shortDate) || post.place ? (
                <p className="mt-1 truncate text-xs font-medium text-white/90">
                  {post.title.trim() ? shortDate : null}
                  {post.title.trim() && post.place ? " · " : null}
                  {post.place}
                </p>
              ) : null}
            </div>
            {post.photos.length > 1 ? (
              <p className="shrink-0 pt-0.5 text-xs font-medium tabular-nums text-white/85">
                <span aria-hidden>
                  ({String(post.photos.length).padStart(2, "0")})
                </span>
                <span className="sr-only">{post.photos.length} photos</span>
              </p>
            ) : null}
          </div>
        )}

        <div className="deck-info pointer-events-none relative mt-auto flex flex-col gap-1 px-4 pb-4">
          {post.story && !wordsOnly ? (
            <p className="line-clamp-2 break-words text-sm leading-snug opacity-85">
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
