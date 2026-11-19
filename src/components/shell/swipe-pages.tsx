"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

const MS = 200;

function isTabPage(): boolean {
  const p = window.location.pathname.replace(/\/$/, "") || "/";
  return p === "/" || p === "/circle";
}

/**
 * The signed in page area (spec 0018). On phones a swipe from the left edge goes back. The edge is a thin strip that
 * takes those touches itself, which stops iPhone drawing its own back swipe (it shows the old page and its tab bar
 * twice). Only the strip listens with a blocking handler, so ordinary touches and scrolling are never held up. The page
 * area follows the finger a little and dims, then the earlier page fades in; the top bar and tab bar never move.
 * Hearth and Circle slide between each other in `tab-pager.tsx`.
 */
export function SwipePages({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const main = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const forward = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const el = main.current;
    const edge = strip.current;
    if (!el || !edge) return;
    let startX = 0;
    let startY = 0;
    let mode: "idle" | "undecided" | "drag" = "idle";
    let dx = 0;

    const reset = () => {
      el.style.transition = `transform ${MS}ms ease-out, opacity ${MS}ms ease-out`;
      el.style.transform = "";
      el.style.opacity = "";
      window.setTimeout(() => (el.style.transition = ""), MS);
    };

    const onStart = (event: TouchEvent) => {
      // Taking the touch here stops iPhone's own back swipe.
      if (event.cancelable) event.preventDefault();
      if (event.touches.length !== 1 || isTabPage()) {
        mode = "idle";
        return;
      }
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      dx = 0;
      mode = "undecided";
    };

    const onMove = (event: TouchEvent) => {
      if (mode === "idle") return;
      const t = event.touches[0];
      const mx = t.clientX - startX;
      const my = t.clientY - startY;
      if (mode === "undecided") {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        if (mx <= 0 || Math.abs(mx) <= Math.abs(my) * 1.5) {
          mode = "idle";
          return;
        }
        mode = "drag";
        el.style.willChange = "transform, opacity";
      }
      if (event.cancelable) event.preventDefault();
      dx = Math.max(0, mx);
      el.style.transition = "none";
      el.style.transform = `translate3d(${dx * 0.5}px,0,0)`;
      el.style.opacity = String(1 - Math.min(0.4, dx / window.innerWidth));
    };

    const onEnd = () => {
      const was = mode;
      mode = "idle";
      if (was !== "drag") return;
      el.style.willChange = "";
      if (dx < window.innerWidth * 0.3) {
        reset();
        return;
      }
      // Go back: the page area dims in place until the earlier page is there.
      el.style.transition = "none";
      el.style.transform = "";
      el.style.opacity = "0.5";
      if (window.history.length > 1) router.back();
      else router.push("/");
      window.setTimeout(reset, 450);
    };

    // The right edge is only held so iPhone's own forward swipe cannot open an old page while you swipe to Circle.
    const right = forward.current;
    const hold = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    right?.addEventListener("touchstart", hold, { passive: false });
    edge.addEventListener("touchstart", onStart, { passive: false });
    edge.addEventListener("touchmove", onMove, { passive: false });
    edge.addEventListener("touchend", onEnd);
    edge.addEventListener("touchcancel", onEnd);
    return () => {
      right?.removeEventListener("touchstart", hold);
      edge.removeEventListener("touchstart", onStart);
      edge.removeEventListener("touchmove", onMove);
      edge.removeEventListener("touchend", onEnd);
      edge.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  return (
    <>
      <main ref={main} data-app-main className={className}>
        {children}
      </main>
      {/* The edge: phones only, clear of the top bar and tab bar so their buttons still work. */}
      <div
        ref={strip}
        aria-hidden
        data-edge
        className="fixed bottom-24 left-0 top-20 z-40 w-5 touch-none md:hidden"
      />
      <div
        ref={forward}
        aria-hidden
        data-edge
        className="fixed bottom-24 right-0 top-20 z-40 w-5 touch-none md:hidden"
      />
    </>
  );
}
