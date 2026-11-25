"use client";

import { useRef, useState, ViewTransition, type KeyboardEvent } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExpandIcon,
  HeartIcon,
} from "@/components/ui/icons";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import { cn } from "@/lib/cn";
import type { FeedPhoto } from "@/lib/hearth";

/** Spec 0013 AC-3: the frame has the first photo's shape, kept between 4:5 and 16:9 (spec 0010 allowed 1.91:1). */
export function frameRatio(first?: { width: number; height: number }): number {
  if (!first || first.width <= 0 || first.height <= 0) return 4 / 3;
  return Math.min(16 / 9, Math.max(0.8, first.width / first.height));
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Spec 0010 AC-4, AC-7. Every photo of the Moment in a scroll snap strip, with previous and next buttons and a
 * "2 of 5" counter. A double tap or double click calls `onDoubleTap` (likes, never unlikes) and shows a heart for
 * about 0.8 seconds unless the person prefers reduced motion. `onExpand` adds a button that opens the big viewer.
 */
export function PostCarousel({
  photos,
  seed,
  title,
  onDoubleTap,
  canLike,
  onExpand,
  onOpen,
  thumbs = false,
  square = false,
}: {
  /** Design test (album look): a 1:1 frame, each photo center cropped to fill it. */
  square?: boolean;
  photos: FeedPhoto[];
  seed: string;
  title: string;
  onDoubleTap: () => void;
  canLike: boolean;
  onExpand?: (index: number) => void;
  /** Feed only: a single tap opens the Moment. A double tap still likes, so the open waits a moment for a second tap. */
  onOpen?: () => void;
  /** Moment page: a strip of small photos under the frame, to jump to one. */
  thumbs?: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [burst, setBurst] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const many = photos.length > 1;

  const goTo = (next: number) => {
    const el = strip.current;
    if (!el) return;
    const clamped = Math.min(photos.length - 1, Math.max(0, next));
    el.scrollTo({
      left: clamped * el.clientWidth,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
    setIndex(clamped);
  };

  const onKey = (event: KeyboardEvent) => {
    if (!many) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(index + 1);
    }
  };

  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tap = () => {
    if (!onOpen) return;
    if (openTimer.current) clearTimeout(openTimer.current);
    openTimer.current = setTimeout(onOpen, 280);
  };

  const doubleTap = () => {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (!canLike) return;
    onDoubleTap();
    if (prefersReducedMotion()) return;
    setBurst((n) => n + 1);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setBurst(0), 800);
  };

  const ratio = square ? 1 : frameRatio(photos[0]);

  return (
    // Spec 0013 AC-12: the same name on the feed frame and the Moment page frame, so the lead photo morphs.
    <>
      <ViewTransition
        name={`moment-photo-${seed}`}
        share="morph"
        default="none"
      >
        <div
          className={cn(
            "relative overflow-hidden bg-border",
            square ? "rounded-[3px] ring-1 ring-border" : "sm:rounded-lg",
          )}
          style={{ aspectRatio: String(ratio) }}
          onClick={tap}
          onDoubleClick={doubleTap}
        >
          {photos.length === 0 ? (
            <PhotoPlaceholder seed={seed} className="size-full" />
          ) : (
            <div
              ref={strip}
              role="group"
              aria-roledescription="carousel"
              aria-label={`Photos of ${title}`}
              tabIndex={many ? 0 : undefined}
              onKeyDown={onKey}
              onScroll={(event) => {
                const el = event.currentTarget;
                if (el.clientWidth > 0)
                  setIndex(Math.round(el.scrollLeft / el.clientWidth));
              }}
              className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              style={{ touchAction: "pan-x pan-y" }}
            >
              {photos.map((photo, i) => (
                <div
                  key={photo.id}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${photos.length}`}
                  className="size-full shrink-0 snap-center"
                >
                  {photo.url ? (
                    <Photo
                      src={photo.url}
                      alt=""
                      fit={square ? "fill" : "contain"}
                      seed={photo.id}
                      eager={i === 0}
                    />
                  ) : (
                    <PhotoPlaceholder seed={photo.id} className="size-full" />
                  )}
                </div>
              ))}
            </div>
          )}

          {burst > 0 ? (
            <span
              key={burst}
              aria-hidden="true"
              data-like-burst
              className="like-burst pointer-events-none absolute inset-0 flex items-center justify-center text-on-scrim drop-shadow-lg"
            >
              <HeartIcon filled className="size-24" />
            </span>
          ) : null}

          {many ? (
            <>
              {index > 0 ? (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => goTo(index - 1)}
                  className={navButton("left-2")}
                >
                  <ChevronLeftIcon />
                </button>
              ) : null}
              {index < photos.length - 1 ? (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => goTo(index + 1)}
                  className={navButton("right-2")}
                >
                  <ChevronRightIcon />
                </button>
              ) : null}
              <p
                aria-live="polite"
                className="absolute right-2 top-2 rounded-full bg-scrim px-2.5 py-1 text-xs font-medium text-on-scrim"
              >
                {index + 1} of {photos.length}
              </p>
            </>
          ) : null}

          {onExpand && photos.length > 0 ? (
            <button
              type="button"
              aria-label="Open photos"
              onClick={() => onExpand(index)}
              className="press absolute bottom-2 right-2 inline-flex size-11 items-center justify-center rounded-full bg-scrim text-on-scrim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ExpandIcon />
            </button>
          ) : null}
        </div>
      </ViewTransition>
      {thumbs && many ? (
        <div className="-mb-1 flex gap-2 overflow-x-auto pt-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.map((photo, i) => (
            <button
              key={photo.id}
              type="button"
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => goTo(i)}
              className={cn(
                "relative block size-14 shrink-0 overflow-hidden rounded-lg bg-border transition-opacity",
                i === index
                  ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                  : "opacity-70",
              )}
            >
              {photo.url ? (
                <Photo src={photo.url} alt="" seed={photo.id} fit="fill" />
              ) : (
                <PhotoPlaceholder seed={photo.id} className="size-full" />
              )}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

const navButton = (side: string) =>
  cn(
    "press absolute top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-scrim text-on-scrim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
    side,
  );
