"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fullPhotoUrlAction } from "@/app/actions/moments";
import { Avatar } from "@/components/ui/avatar";
import { CalendarIcon, ChevronLeftIcon, PinIcon } from "@/components/ui/icons";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import { cn } from "@/lib/cn";
import type { EchoPreview } from "@/lib/data/feed";
import { formatEventDate } from "@/lib/event-date";
import type { FeedPost } from "@/lib/hearth";
import { momentLabel } from "@/lib/moment-label";
import { relativeTime } from "@/lib/notification-text";
import { LikedBy } from "./liked-by";
import { PostActions } from "./post-actions";
import { PostMenu } from "./post-menu";

const OPEN_MS = 560;
const CLOSE_MS = 380;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Moves the photo between its card (`card`, on screen) and its place at the top (`home`). */
function flight(card: DOMRect, home: DOMRect): Keyframe[] {
  return [
    {
      left: `${card.left - home.left}px`,
      top: `${card.top - home.top}px`,
      width: `${card.width}px`,
      height: `${card.height}px`,
      borderRadius: "18px",
      "--hero-fade": "100%",
    },
    {
      left: "0px",
      top: "0px",
      width: `${home.width}px`,
      height: `${home.height}px`,
      borderRadius: "0px",
      "--hero-fade": "50%",
    },
  ];
}

/**
 * A Moment taking the whole screen, opened from its card on Home. The card's photo slides up and settles against the
 * top, melting into the page from about a third of the way down, and every detail follows under it. The only control
 * on top is Back, which sends the photo home to its card. A native modal <dialog>, so focus is trapped, Escape goes
 * back, and the Echo and people dialogs opened from here stack above it. The photos swipe sideways.
 */
export function MomentFullscreen({
  post,
  viewerId,
  authorName,
  isAuthor,
  liked,
  likedBy,
  echoCount,
  latestEchoes,
  gone,
  notice,
  getOrigin,
  onHeart,
  onLike,
  onEchoes,
  onClose,
}: {
  post: FeedPost;
  viewerId: string;
  authorName: string;
  isAuthor: boolean;
  liked: boolean;
  likedBy: FeedPost["likedBy"];
  echoCount: number;
  latestEchoes: EchoPreview[];
  gone: boolean;
  notice: string | null;
  /** Where the card is on screen, so the photo can leave it and return to it. */
  getOrigin: () => DOMRect | null;
  onHeart: () => void;
  /** Double tap on a photo: likes, never unlikes. */
  onLike: () => void;
  onEchoes: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const photoFrame = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const asked = useRef(new Set<string>());
  const [index, setIndex] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [closing, setClosing] = useState(false);
  const label = momentLabel(post.title, post.eventDate);
  const current = post.photos[index];
  const many = post.photos.length > 1;
  const backdrop = current ? (urls[current.key] ?? current.url) : null;
  const canEcho = post.relation === "friend" && !post.echoFull && !gone;

  // Read once, on the way in. A layout effect, so the first frame painted already has the photo on its card.
  const originRef = useRef(getOrigin);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !el.open) {
      el.showModal();
      // Focus the screen itself: Back does not start out ringed, and the arrow keys work at once.
      el.focus();
    }
    const card = originRef.current();
    const home = hero.current?.getBoundingClientRect();
    if (card && home && home.width > 0 && !reducedMotion()) {
      photoFrame.current?.animate?.(flight(card, home), {
        duration: OPEN_MS,
        easing: EASE,
      });
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (index === 0 || !current || asked.current.has(current.key)) return;
    asked.current.add(current.key);
    fullPhotoUrlAction(post.id, current.key)
      .then((url) => {
        if (url) setUrls((all) => ({ ...all, [current.key]: url }));
      })
      .catch(() => {
        // The small picture stays.
      });
  }, [index, current, post.id]);

  const leave = () => {
    if (closing) return;
    const card = getOrigin();
    const home = hero.current?.getBoundingClientRect();
    const frame = photoFrame.current;
    if (!card || !home || !frame?.animate || reducedMotion()) {
      ref.current?.close();
      return;
    }
    setClosing(true);
    frame.animate(flight(card, home).reverse(), {
      duration: CLOSE_MS,
      easing: EASE,
      fill: "forwards",
    });
    window.setTimeout(() => ref.current?.close(), CLOSE_MS);
  };

  const go = (next: number) => {
    const el = strip.current;
    if (!el) return;
    const clamped = Math.min(post.photos.length - 1, Math.max(0, next));
    el.scrollTo?.({ left: clamped * el.clientWidth, behavior: "smooth" });
    setIndex(clamped);
  };

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      tabIndex={-1}
      // Always dark: the words sit on the photo and its colors.
      data-theme="dark"
      data-closing={closing || undefined}
      className="moment-full outline-none"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        leave();
      }}
      // Dialogs opened from inside bubble their events here: only react to our own.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "ArrowLeft") go(index - 1);
        if (event.key === "ArrowRight") go(index + 1);
      }}
    >
      <div aria-hidden className="full-bg">
        {backdrop ? (
          <span style={{ backgroundImage: `url("${backdrop}")` }} />
        ) : (
          <span className="deck-nophoto" />
        )}
      </div>

      <button
        type="button"
        aria-label="Back"
        onClick={leave}
        className="full-back press absolute left-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-20 inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <ChevronLeftIcon />
      </button>

      <div
        ref={scroller}
        className="relative h-full overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <div ref={hero} className="full-hero">
          <div ref={photoFrame} className="full-photo">
            {post.photos.length === 0 ? (
              <span className="deck-nophoto block size-full" />
            ) : (
              <div
                ref={strip}
                onScroll={(event) => {
                  const el = event.currentTarget;
                  if (el.clientWidth > 0)
                    setIndex(Math.round(el.scrollLeft / el.clientWidth));
                }}
                onDoubleClick={onLike}
                className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {post.photos.map((photo, i) => {
                  const src = urls[photo.key] ?? photo.url;
                  return (
                    <div
                      key={photo.id}
                      className="size-full shrink-0 snap-center"
                    >
                      {src ? (
                        <Photo
                          key={src}
                          src={src}
                          alt=""
                          fit="fill"
                          seed={photo.id}
                          eager={i === 0}
                        />
                      ) : (
                        <PhotoPlaceholder
                          seed={photo.id}
                          className="size-full"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="full-body relative z-10 mx-auto flex w-full max-w-feed flex-col gap-5 px-5 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
          <div className="flex flex-col gap-3">
            {many ? (
              <p className="flex items-center gap-1.5">
                {post.photos.map((photo, i) => (
                  <span
                    key={photo.id}
                    aria-hidden
                    className={cn(
                      "h-1.5 rounded-full transition-all duration-300",
                      i === index
                        ? "w-5 bg-foreground"
                        : "w-1.5 bg-foreground/40",
                    )}
                  />
                ))}
                <span aria-live="polite" className="sr-only">
                  {index + 1} of {post.photos.length}
                </span>
              </p>
            ) : null}
            <h2 className="break-words text-[2.25rem] font-medium leading-[1.08] tracking-tight">
              {label}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-foreground/80">
              <span className="inline-flex items-center gap-1.5 [&>svg]:size-4">
                <CalendarIcon aria-hidden />
                {formatEventDate(post.eventDate)}
              </span>
              {post.place ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 [&>svg]:size-4">
                  <PinIcon aria-hidden />
                  {post.place}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Avatar {...post.author} size={36} labelled={false} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                <span className="text-muted">by </span>
                <span className="font-semibold">{authorName}</span>
              </p>
              <p className="text-xs text-muted">
                Shared{" "}
                <time dateTime={post.sharedAt} suppressHydrationWarning>
                  {relativeTime(post.sharedAt)}
                </time>
              </p>
            </div>
            <PostMenu
              id={post.id}
              title={label}
              href={post.href}
              isAuthor={isAuthor}
              onEdit={() => ref.current?.close()}
            />
          </div>

          {post.story ? (
            <p className="whitespace-pre-line break-words text-base leading-relaxed text-foreground/90">
              {post.story}
            </p>
          ) : null}

          <div className="flex flex-col gap-1">
            <div className="-ml-2">
              <PostActions
                relation={post.relation}
                liked={liked}
                likeCount={likedBy.length}
                echoCount={echoCount}
                gone={gone}
                threadHref={post.href}
                onHeart={onHeart}
                onEchoOpen={onEchoes}
                people={post.companions}
                viewerId={viewerId}
              />
            </div>
            <LikedBy likedBy={likedBy} viewerId={viewerId} />
            {notice ? (
              <p role="alert" className="text-sm text-danger">
                {notice}
              </p>
            ) : null}
          </div>

          {post.companions.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Shared with
              </h3>
              <ul className="flex flex-wrap gap-2">
                {post.companions.map((person) => (
                  <li
                    key={person.id}
                    className="full-chip flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm"
                  >
                    <Avatar {...person} size={28} labelled={false} />
                    {person.id === viewerId ? "You" : person.displayName}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {many ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Photos
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {post.photos.map((photo, i) => (
                  <button
                    key={photo.id}
                    type="button"
                    aria-label={`Show photo ${i + 1}`}
                    aria-current={i === index ? "true" : undefined}
                    onClick={() => {
                      go(i);
                      scroller.current?.scrollTo?.({
                        top: 0,
                        behavior: "smooth",
                      });
                    }}
                    className={cn(
                      "press aspect-square overflow-hidden rounded-xl transition-opacity focus-visible:outline-2 focus-visible:outline-accent",
                      i === index ? "ring-2 ring-foreground" : "opacity-75",
                    )}
                  >
                    {photo.url ? (
                      <Photo
                        src={photo.url}
                        alt=""
                        fit="fill"
                        seed={photo.id}
                      />
                    ) : (
                      <PhotoPlaceholder seed={photo.id} className="size-full" />
                    )}
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section className="flex flex-col gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Echoes{echoCount > 0 ? ` · ${echoCount}` : ""}
            </h3>
            {latestEchoes.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {latestEchoes.map((echo) => (
                  <li key={echo.id} className="flex gap-3">
                    <Avatar {...echo.author} size={28} labelled={false} />
                    <p className="min-w-0 flex-1 whitespace-pre-line break-words text-sm">
                      <span className="font-semibold">
                        {echo.author.displayName}
                      </span>{" "}
                      {echo.text}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            {canEcho || echoCount > 0 ? (
              <button
                type="button"
                onClick={onEchoes}
                className="full-chip press min-h-11 rounded-full px-5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
              >
                {canEcho ? "Add an Echo" : "See all Echoes"}
              </button>
            ) : (
              <p className="text-sm text-muted">No Echoes yet.</p>
            )}
          </section>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
