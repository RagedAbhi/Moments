"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  directionOf,
  dragOffset,
  landingTab,
  nearerTab,
  releaseVelocity,
} from "@/lib/pager";
import {
  setTabOverride,
  setTabPending,
  tabIndex,
  useTabIndex,
} from "./tab-store";

const PATHS = ["/", "/circle"] as const;

/** The event the tab bar sends so a tap on Hearth or Circle slides instead of reloading (see `tabClick`). */
export const TAB_EVENT = "moments:tab";

/** Set just before the pager changes the address itself, so the page counter does not count it as a new page. */
export const TAB_SWAP_FLAG = "__momentsTabSwap";

/** Anything open on top of the page: a swipe must not start under it. */
const OVERLAY =
  "dialog[open], [role='dialog'], [aria-modal='true'], [role='menu'], [aria-haspopup][aria-expanded='true']";

/** True when the touch started in something that scrolls sideways, takes typing, or is a dialog. */
function blocked(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.matches("input, textarea, select, dialog, [data-no-swipe]"))
      return true;
    if (el.scrollWidth > el.clientWidth + 1) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === "auto" || overflow === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** Typing, the keyboard up, or something open on top: not a moment for a page swipe (spec 0018 AC-30 b). */
function interrupted(): boolean {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (active.matches("input, textarea, select") || active.isContentEditable)
  )
    return true;
  const inset = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--kb-inset"),
  );
  if (inset > 0) return true;
  return document.querySelector(OVERLAY) !== null;
}

/**
 * Hearth and Circle side by side (spec 0018 AC-25 and AC-30), built on the rules of Apple's fluid interfaces talk:
 * - the page follows the finger 1:1 from the first sideways move, with a rubber band toward the side with no page;
 * - on release the landing page is chosen from where the flick would come to rest (momentum projection), and the
 *   spring starts at the finger's own speed (no seam);
 * - a touch or a tab tap during the settle takes hold of the strip where it is, and the latest one wins;
 * - the spring is critically damped (no bounce past the page edge) and only `transform` moves, so the work stays on
 *   the compositor and the bars never move;
 * - if the address changes some other way (a link, back) the slide stops and the page the address names shows at once.
 * The address is kept in step with `replaceState`, so a refresh opens the page you were on and the back button is
 * not filled with tab switches. Without touch the pages are plain links. The rules are in `src/lib/pager.ts`.
 */
export function TabPager({
  hearth,
  circle,
}: {
  hearth: ReactNode;
  circle: ReactNode;
}) {
  const pathname = usePathname();
  const index = useTabIndex(pathname);
  const wrap = useRef<HTMLDivElement>(null);
  const other = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const indexRef = useRef(index);
  const x = useRef(0); // the strip's current offset from rest, in px
  const refocus = useRef(false);
  const abort = useRef<() => void>(() => {});

  // The address changed from somewhere else (a link, back): stop any slide and follow it.
  useEffect(() => {
    abort.current();
    setTabOverride(null);
  }, [pathname]);

  // A new page is now the one in the flow: put the strip back at rest, with no animation.
  useLayoutEffect(() => {
    indexRef.current = index;
    const el = wrap.current;
    if (!el) return;
    x.current = 0;
    el.style.transform = "";
    el.style.willChange = "";
    if (other.current) {
      other.current.style.visibility = "";
      other.current.style.top = "";
    }
    window.scrollTo(0, 0);
    // Focus was inside the page that just went inert: bring it to the new page's heading (AC-30 d).
    if (refocus.current) {
      refocus.current = false;
      const heading = current.current?.querySelector<HTMLElement>("h1");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  }, [index]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const phone = window.matchMedia("(max-width: 767.98px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let settling = false;
    let velocity = 0; // the strip's live speed while it settles, in px/s
    let startX = 0;
    let startY = 0;
    let base = 0;
    let mode: "idle" | "undecided" | "drag" = "idle";
    let samples: Array<{ t: number; x: number }> = [];

    const paint = () => {
      el.style.transform = `translate3d(${x.current}px,0,0)`;
    };

    const prepare = () => {
      // The waiting page lines up with the top of what is on screen, wherever the page is scrolled to.
      const top = Math.max(0, -el.getBoundingClientRect().top);
      if (other.current) {
        other.current.style.top = `${top}px`;
        other.current.style.visibility = "visible";
      }
      el.style.willChange = "transform";
    };

    const rest = () => {
      if (other.current) {
        other.current.style.visibility = "";
        other.current.style.top = "";
      }
      el.style.willChange = "";
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      settling = false;
      velocity = 0;
    };

    /** Back to rest on the page that is showing, with no animation. */
    const reset = () => {
      stop();
      x.current = 0;
      el.style.transform = "";
      rest();
      setTabPending(null);
    };

    /** A critically damped spring (damping 1.0, response 0.35s) from the live offset and speed to `target`. */
    const spring = (target: number, v0: number, done: () => void) => {
      stop();
      if (still.matches) {
        x.current = target;
        paint();
        done();
        return;
      }
      settling = true;
      const response = 0.35;
      const k = (2 * Math.PI) ** 2 / response ** 2;
      const c = 2 * Math.sqrt(k);
      let v = v0;
      let last = performance.now();
      const step = (now: number) => {
        let dt = Math.min(0.032, (now - last) / 1000);
        last = now;
        // Small fixed sub steps keep the integration stable.
        while (dt > 0) {
          const h = Math.min(dt, 0.004);
          v += (-k * (x.current - target) - c * v) * h;
          x.current += v * h;
          dt -= h;
        }
        velocity = v;
        paint();
        if (Math.abs(x.current - target) < 0.4 && Math.abs(v) < 8) {
          x.current = target;
          paint();
          settling = false;
          velocity = 0;
          done();
          return;
        }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    const land = (to: number) => {
      // Remember whether focus is about to be left in a page that goes inert.
      const focused = document.activeElement;
      refocus.current =
        focused !== document.body && !!focused && el.contains(focused);
      try {
        (window as unknown as Record<string, boolean>)[TAB_SWAP_FLAG] = true;
        window.history.replaceState(window.history.state, "", PATHS[to]);
      } catch {
        // The address could not change: stay on the page the person was on.
        (window as unknown as Record<string, boolean>)[TAB_SWAP_FLAG] = false;
        refocus.current = false;
        reset();
        return;
      }
      setTabOverride(to);
      setTabPending(null);
    };

    /** Go to tab `to` from wherever the strip is now, at the given speed. `to` equal to the showing tab means come back. */
    const goTo = (to: number, v0: number) => {
      const width = el.offsetWidth;
      const from = indexRef.current;
      if (to === from) {
        setTabPending(null);
        spring(0, v0, rest);
        return;
      }
      // The tab bar and the title start changing now, in step with the slide, not when it ends.
      setTabPending(to);
      spring(to > from ? -width : width, v0, () => land(to));
    };

    // An address change from outside, or the app going to the background: settle at once.
    abort.current = () => {
      if (settling || mode !== "idle") {
        mode = "idle";
        reset();
      }
    };
    const onHidden = () => {
      if (!document.hidden) return;
      if (mode === "drag" || settling) {
        const to = nearerTab(indexRef.current, x.current, el.offsetWidth);
        mode = "idle";
        stop();
        if (to === indexRef.current) reset();
        else land(to);
      }
    };
    document.addEventListener("visibilitychange", onHidden);

    // A tap on a tab: slide there, from wherever the strip is now. The latest target wins.
    const onTab = (event: Event) => {
      const detail = (event as CustomEvent<{ href: string; handled: boolean }>)
        .detail;
      if (!PATHS.includes(detail.href as (typeof PATHS)[number])) return;
      detail.handled = true;
      const to = tabIndex(detail.href);
      if (to === indexRef.current && !settling && x.current === 0) return;
      prepare();
      goTo(to, velocity);
    };
    window.addEventListener(TAB_EVENT, onTab);

    const onStart = (event: TouchEvent) => {
      mode = "idle";
      if (!phone.matches || event.touches.length !== 1) return;
      const target = event.target as Element;
      if (!target.closest("[data-app-main], [data-edge]")) return;
      if (blocked(target) || interrupted()) return;
      const t = event.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      if (settling) {
        // Caught mid flight: take hold of it where it is. Where it was heading is not decided any more.
        stop();
        setTabPending(null);
        base = x.current;
        mode = "drag";
      } else {
        base = 0;
        mode = "undecided";
      }
      samples = [{ t: event.timeStamp, x: x.current }];
    };

    const onMove = (event: TouchEvent) => {
      if (mode === "idle") return;
      const t = event.touches[0];
      const mx = t.clientX - startX;
      const my = t.clientY - startY;
      if (mode === "undecided") {
        const direction = directionOf(mx, my);
        if (direction === "undecided") return;
        if (direction === "other") {
          // Decided: up and down for the rest of this touch.
          mode = "idle";
          return;
        }
        mode = "drag";
        prepare();
      }
      x.current = dragOffset(indexRef.current, base, mx, el.offsetWidth);
      paint();
      samples.push({ t: event.timeStamp, x: x.current });
      if (samples.length > 6) samples.shift();
    };

    const release = (cancelled: boolean) => {
      if (mode !== "drag") {
        mode = "idle";
        return;
      }
      mode = "idle";
      // Hold off the tap that would follow a drag that ended over a link. A new touch clears it.
      const swallow = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", swallow, true);
      const clear = () => {
        window.removeEventListener("click", swallow, true);
        document.removeEventListener("touchstart", clear, true);
      };
      document.addEventListener("touchstart", clear, true);
      window.setTimeout(clear, 350);

      const v = releaseVelocity(samples);
      const here = indexRef.current;
      // A cut off touch (iOS took it) is a release with no flick: settle on the nearer page.
      goTo(
        cancelled
          ? nearerTab(here, x.current, el.offsetWidth)
          : landingTab(here, x.current, v, el.offsetWidth),
        cancelled ? 0 : v,
      );
    };

    const onEnd = () => release(false);
    const onCancel = () => release(true);

    // Passive everywhere: `touch-action: pan-y` on the page area gives sideways drags to us and keeps scrolling on the
    // browser's own thread, so nothing waits on this code.
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      stop();
      abort.current = () => {};
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener(TAB_EVENT, onTab);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, []);

  const panes = [hearth, circle];
  return (
    <div
      ref={wrap}
      // overflow-y-clip: the page that is not showing waits beside this one (absolute), and without the clip its
      // full height still counts toward how far the window scrolls, so a short Circle scrolled as far as a long Album.
      className="relative min-h-[70dvh] touch-pan-y overflow-y-clip overscroll-x-none"
    >
      {panes.map((pane, i) => {
        const active = i === index;
        return (
          <div
            key={PATHS[i]}
            ref={active ? current : other}
            // The page that is not showing waits beside the other one, out of sight and out of reach.
            inert={!active}
            aria-hidden={!active}
            className={
              active
                ? "relative"
                : "invisible absolute top-0 w-full " +
                  (i > index ? "left-full" : "right-full")
            }
          >
            {pane}
          </div>
        );
      })}
    </div>
  );
}
