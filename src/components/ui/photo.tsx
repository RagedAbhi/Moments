"use client";

import { useCallback, useState } from "react";
import { avatarIndex } from "@/lib/hash";
import { cn } from "@/lib/cn";
import { ImageIcon } from "./icons";

/** The warm gradient shown when a Moment has no photo, or its photo fails to load. N wraps: 6 pairs with 1. */
export function PhotoPlaceholder({
  seed,
  className,
}: {
  seed: string;
  className?: string;
}) {
  const n = avatarIndex(seed);
  const next = (n % 6) + 1;
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex items-center justify-center text-avatar-text",
        className,
      )}
      style={{
        background: `linear-gradient(135deg, var(--avatar-${n}), var(--avatar-${next}))`,
      }}
    >
      <ImageIcon className="size-10 opacity-70" />
    </div>
  );
}

/**
 * `card` crops to a 4:3 box. `fill` crops to whatever box its parent gives it. `whole` shows the entire photo, up to 80% of the screen height.
 * Photos are signed storage links, so this is a plain img, not next/image. A broken or expired link
 * swaps to the gradient. The image can also fail before React starts, when onError would never
 * fire, so the ref callback checks for that too.
 */
export function Photo({
  src,
  alt,
  fit = "card",
  seed,
  className,
  eager = false,
}: {
  src: string;
  alt: string;
  /** `contain` fits the whole photo inside whatever box its parent gives it (the feed carousel). */
  fit?: "card" | "whole" | "fill" | "contain";
  seed: string;
  className?: string;
  /** Load at once instead of when it comes near (the first slide of a carousel). */
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  const check = useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) {
    return (
      <div
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        className={cn(
          fit === "card"
            ? "aspect-[4/3] w-full"
            : fit === "fill" || fit === "contain"
              ? "size-full"
              : "aspect-[4/3] w-full max-h-[80vh]",
          className,
        )}
      >
        <PhotoPlaceholder seed={seed} className="size-full" />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs; next/image cannot optimise them
    <img
      ref={check}
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      onError={() => setFailed(true)}
      className={cn(
        fit === "card"
          ? "aspect-[4/3] w-full object-cover"
          : fit === "contain"
            ? "size-full object-contain"
            : fit === "fill"
            ? "size-full object-cover"
            : "mx-auto max-h-[80vh] w-auto max-w-full object-contain",
        className,
      )}
    />
  );
}
