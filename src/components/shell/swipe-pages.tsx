"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

const EDGE = 24; // px from the left edge where a swipe means "back"
const MS = 200;

function normal(path: string): string {
  return path.replace(/\/$/, "") || "/";
}

/** The two pages that slide side by side live in tab-pager.tsx; this one does not handle them. */
function isTabPage(path: string): boolean {
  const p = normal(path);
  return p === "/" || p === "/circle";
}

/**
 * The signed in page area (spec 0018). On phones a swipe from the left edge goes back. The top bar and the tab bar
 * never move, and the page area only follows the finger and fades the next page in, so the old page and its tab
 * bar are never drawn twice (iPhone's own back swipe does that, so the edge touch is taken here instead).
 * Hearth and Circle slide between each other in `tab-pager.tsx`.
 */
export function SwipePages({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const router = useRouter();
  const waiting = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const phone = window.matchMedia("(max-width: 767.98px)");
    let startX = 0;
    let startY = 0;
    let mode: "idle" | "undecided" | "drag" = "idle";
    let dx = 0;

    const onStart = (event: TouchEvent) => {
      mode = "idle";
      if (!phone.matches || event.touches.length !== 1) return;
      const t = event.touches[0];
      if (t.clientX >= EDGE) return;
      // Taking the edge here stops iPhone drawing its own back swipe, which shows the old page and tab bar twice.
      if (event.cancelable) event.preventDefault();
      if (isTabPage(window.location.pathname)) return;
      startX = t.clientX;
      startY = t.clientY;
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
      }
      if (event.cancelable) event.preventDefault();
      dx = Math.max(0, mx);
      el.style.transition = "none";
      el.style.transform = `translateX(${dx * 0.5}px)`;
      el.style.opacity = String(1 - Math.min(0.4, dx / window.innerWidth));
    };

    const reset = () => {
      el.style.transition = `transform ${MS}ms ease-out, opacity ${MS}ms ease-out`;
      el.style.transform = "";
      el.style.opacity = "";
      window.setTimeout(() => (el.style.transition = ""), MS);
    };

    const onEnd = () => {
      if (mode !== "drag") {
        mode = "idle";
        return;
      }
      mode = "idle";
      if (dx < window.innerWidth * 0.3) {
        reset();
        return;
      }
      // Go back: the page area dims in place until the earlier page is there.
      el.style.transition = "none";
      el.style.transform = "";
      el.style.opacity = "0.5";
      waiting.current = true;
      if (window.history.length > 1) router.back();
      else router.push("/");
      // The earlier page is usually already here within a moment; if not, do not stay dimmed.
      window.setTimeout(() => {
        waiting.current = false;
        reset();
      }, 450);
    };

    document.addEventListener("touchstart", onStart, { passive: false });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  return (
    <main ref={ref} data-app-main className={className}>
      {children}
    </main>
  );
}
