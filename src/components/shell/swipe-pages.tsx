"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** The two tab pages that sit side by side. A swipe moves between them; the bars never move. */
const LEFT_PAGE = "/";
const RIGHT_PAGE = "/circle";
const EDGE = 24; // px from the left edge where a swipe means "back"
const MS = 200;

function normal(path: string): string {
  return path.replace(/\/$/, "") || "/";
}

/** True when the touch started inside something that scrolls sideways, takes typing or is a dialog. */
function blocked(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.matches("input, textarea, select, dialog, [data-no-swipe]")) return true;
    if (el.scrollWidth > el.clientWidth + 1) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === "auto" || overflow === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * The signed in page area (spec 0018). On phones, swiping sideways moves between Hearth and Circle like Instagram, and
 * a swipe from the left edge goes back. Only this area slides: the top bar and the tab bar stay where they are, so
 * the tab bar never doubles. Pages and links work as before without touch.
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
  const pathname = usePathname();
  const pending = useRef<number | null>(null); // the direction we left in: 1 = right, -1 = left
  const last = useRef(pathname);

  // After the new page has arrived, slide it in from the side the old one left towards.
  useEffect(() => {
    const el = ref.current;
    if (!el || last.current === pathname) return;
    last.current = pathname;
    const dir = pending.current;
    pending.current = null;
    if (dir === null) return;
    el.style.transition = "none";
    el.style.transform = `translateX(${-dir * 100}%)`;
    void el.offsetWidth;
    el.style.transition = `transform ${MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
    el.style.transform = "";
    window.setTimeout(() => {
      el.style.transition = "";
    }, MS);
  }, [pathname]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const phone = window.matchMedia("(max-width: 767.98px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let startX = 0;
    let startY = 0;
    let startT = 0;
    let mode: "idle" | "undecided" | "drag" | "ignore" = "idle";
    let dx = 0;
    let fromEdge = false;

    const target = (dir: number): "back" | string | null => {
      const here = normal(window.location.pathname);
      if (dir < 0 && here === LEFT_PAGE) return RIGHT_PAGE;
      if (dir > 0 && here === RIGHT_PAGE) return LEFT_PAGE;
      if (dir > 0 && fromEdge && here !== LEFT_PAGE) return "back";
      return null;
    };

    const onStart = (event: TouchEvent) => {
      mode = "ignore";
      if (!phone.matches || event.touches.length !== 1) return;
      const t = event.touches[0];
      fromEdge = t.clientX < EDGE;
      // Taking the edge ourselves stops iOS drawing its own back swipe, which shows the old page and tab bar twice.
      if (fromEdge && event.cancelable) event.preventDefault();
      if (blocked(event.target)) return;
      startX = t.clientX;
      startY = t.clientY;
      startT = event.timeStamp;
      dx = 0;
      mode = "undecided";
    };

    const onMove = (event: TouchEvent) => {
      if (mode === "idle" || mode === "ignore") return;
      const t = event.touches[0];
      const mx = t.clientX - startX;
      const my = t.clientY - startY;
      if (mode === "undecided") {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        mode =
          Math.abs(mx) > Math.abs(my) * 1.5 && target(Math.sign(mx)) !== null
            ? "drag"
            : "ignore";
        if (mode === "ignore") return;
      }
      if (event.cancelable) event.preventDefault();
      // Only the allowed direction moves; the rest of the way resists.
      dx = target(Math.sign(mx)) !== null ? mx : mx / 4;
      el.style.transition = "none";
      el.style.transform = `translateX(${dx}px)`;
    };

    const settle = () => {
      el.style.transition = `transform ${MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
      el.style.transform = "";
      window.setTimeout(() => (el.style.transition = ""), MS);
    };

    const onEnd = (event: TouchEvent) => {
      if (mode !== "drag") {
        mode = "idle";
        return;
      }
      mode = "idle";
      const dir = Math.sign(dx);
      const dest = target(dir);
      const speed = Math.abs(dx) / Math.max(1, event.timeStamp - startT);
      if (!dest || (Math.abs(dx) < window.innerWidth * 0.3 && speed < 0.5)) {
        settle();
        return;
      }
      pending.current = dir;
      el.style.transition = still.matches ? "none" : `transform ${MS}ms ease-out`;
      el.style.transform = `translateX(${dir * 100}%)`;
      const go = () => (dest === "back" ? (window.history.length > 1 ? router.back() : router.push("/")) : router.push(dest));
      window.setTimeout(go, still.matches ? 0 : MS);
      // If the page never changes, bring the old one back.
      window.setTimeout(() => {
        if (pending.current !== null) {
          pending.current = null;
          settle();
        }
      }, 2500);
    };

    const onCancel = () => {
      if (mode === "drag") settle();
      mode = "idle";
    };

    document.addEventListener("touchstart", onStart, { passive: false });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onCancel);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, [router]);

  return (
    <main ref={ref} data-app-main className={className}>
      {children}
    </main>
  );
}
