"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  setTabOverride,
  setTabPending,
  tabIndex,
  useTabIndex,
} from "./tab-store";

const PATHS = ["/", "/circle"] as const;

/** The event the tab bar sends so a tap on Hearth or Circle slides instead of reloading (see `tabClick`). */
export const TAB_EVENT = "moments:tab";

/** Apple's momentum projection (WWDC "Designing Fluid Interfaces"): where a flick at `v` px/s would come to rest. */
function project(v: number, rate = 0.995): number {
  return ((v / 1000) * rate) / (1 - rate);
}

/** Soft resistance for a drag toward a side with nothing there. */
function rubberband(overshoot: number, dimension: number): number {
  const c = 0.55;
  return (
    (Math.sign(overshoot) * (Math.abs(overshoot) * dimension * c)) /
    (dimension + c * Math.abs(overshoot))
  );
}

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

/**
 * Hearth and Circle side by side (spec 0018), built on the rules of Apple's fluid interfaces talk:
 * - the page follows the finger 1:1 from the first move, with a rubber band toward the side with no page;
 * - on release the landing page is chosen from where the flick would come to rest (momentum projection), not from
 *   where the finger let go, and the spring starts at the finger's own speed (no seam);
 * - a touch during the settle grabs the strip where it is, so it can be caught and sent back;
 * - the spring is critically damped (no bounce past the page edge) and only `transform` moves, so the work stays on
 *   the compositor and the bars never move.
 * The address is kept in step with `replaceState`, so a refresh opens the page you were on and the back button is
 * not filled with tab switches. Without touch the pages are plain links.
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
  const indexRef = useRef(index);
  const x = useRef(0); // the strip's current offset from rest, in px

  // The address changed from somewhere else (a link, back): follow it.
  useEffect(() => {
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
  }, [index]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const phone = window.matchMedia("(max-width: 767.98px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let settling = false;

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

    /** A critically damped spring (damping 1.0, response 0.35s) from the live offset and speed to `target`. */
    const spring = (target: number, v0: number, done: () => void) => {
      cancelAnimationFrame(raf);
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
        paint();
        if (Math.abs(x.current - target) < 0.4 && Math.abs(v) < 8) {
          x.current = target;
          paint();
          settling = false;
          done();
          return;
        }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    const land = (to: number) => {
      const from = indexRef.current;
      if (to === from) {
        spring(0, 0, rest);
        return;
      }
      setTabOverride(to);
      setTabPending(null);
      window.history.replaceState(window.history.state, "", PATHS[to]);
    };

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

    // A tap on a tab: slide there.
    const onTab = (event: Event) => {
      const detail = (event as CustomEvent<{ href: string; handled: boolean }>)
        .detail;
      if (!PATHS.includes(detail.href as (typeof PATHS)[number])) return;
      detail.handled = true;
      const to = tabIndex(detail.href);
      if (to === indexRef.current) return;
      prepare();
      goTo(to, 0);
    };
    window.addEventListener(TAB_EVENT, onTab);

    let startX = 0;
    let startY = 0;
    let base = 0;
    let mode: "idle" | "undecided" | "drag" = "idle";
    let samples: Array<{ t: number; x: number }> = [];

    const onStart = (event: TouchEvent) => {
      mode = "idle";
      if (!phone.matches || event.touches.length !== 1) return;
      const target = event.target as Element;
      if (!target.closest("[data-app-main], [data-edge]")) return;
      if (blocked(target)) return;
      const t = event.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      if (settling) {
        // Caught mid flight: take hold of it where it is.
        cancelAnimationFrame(raf);
        settling = false;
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
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        if (Math.abs(mx) <= Math.abs(my) * 1.5) {
          mode = "idle";
          return;
        }
        mode = "drag";
        prepare();
      }
      const width = el.offsetWidth;
      // Hearth has a page to its right (drag left, negative); Circle has one to its left (drag right, positive).
      const lo = indexRef.current === 0 ? -width : 0;
      const hi = indexRef.current === 0 ? 0 : width;
      let next = base + mx;
      if (next > hi) next = hi + rubberband(next - hi, width);
      else if (next < lo) next = lo + rubberband(next - lo, width);
      x.current = next;
      paint();
      samples.push({ t: event.timeStamp, x: next });
      if (samples.length > 6) samples.shift();
    };

    const release = (cancelled: boolean) => {
      if (mode !== "drag") {
        mode = "idle";
        return;
      }
      mode = "idle";
      // Hold off the tap that would follow a drag that ended over a link.
      const stop = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", stop, true);
      window.setTimeout(() => window.removeEventListener("click", stop, true), 350);

      const first = samples[0];
      const lastSample = samples[samples.length - 1];
      const dt = Math.max(1, lastSample.t - first.t);
      const v = ((lastSample.x - first.x) / dt) * 1000; // px/s
      const here = indexRef.current;
      const width = el.offsetWidth;
      if (cancelled) {
        goTo(here, v);
        return;
      }
      const projected = x.current + project(v);
      // Past halfway toward the other page, counting the throw, means go.
      const go = here === 0 ? projected < -width / 2 : projected > width / 2;
      goTo(go ? 1 - here : here, v);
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
      cancelAnimationFrame(raf);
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
      className="relative min-h-[70dvh] touch-pan-y"
    >
      {panes.map((pane, i) => {
        const active = i === index;
        return (
          <div
            key={PATHS[i]}
            ref={active ? undefined : other}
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
