"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const PATHS = ["/", "/circle"] as const;
const MS = 220;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** The event the tab bar sends so a tap on Hearth or Circle slides instead of reloading (see `tabClick`). */
export const TAB_EVENT = "moments:tab";

export function tabIndex(path: string): number {
  return path.replace(/\/$/, "") === "/circle" ? 1 : 0;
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
 * Hearth and Circle side by side (spec 0018). Both pages are already on the screen's side, so a drag shows the other one
 * coming in beside the first, like Instagram, with nothing to load. The top bar and tab bar never move. A drag or a tab
 * tap ends by changing the address with `replaceState` (Next follows it), so the page the person sees and the address
 * always agree and the back button is not filled with tab switches. Without touch the pages still work as plain links.
 */
export function TabPager({
  hearth,
  circle,
}: {
  hearth: ReactNode;
  circle: ReactNode;
}) {
  const pathname = usePathname();
  const index = tabIndex(pathname);
  const wrap = useRef<HTMLDivElement>(null);
  const other = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const indexRef = useRef(index);

  // The address has changed: the new page is now the one in the flow, so put the strip back at rest.
  useLayoutEffect(() => {
    indexRef.current = index;
    const el = wrap.current;
    if (!el) return;
    el.style.transition = "none";
    el.style.transform = "";
    if (other.current) other.current.style.visibility = "";
    busy.current = false;
    window.scrollTo(0, 0);
  }, [index]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const phone = window.matchMedia("(max-width: 767.98px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    const show = (visible: boolean) => {
      if (other.current)
        other.current.style.visibility = visible ? "visible" : "";
    };

    const finish = (to: number) => {
      const slide = still.matches ? "none" : `transform ${MS}ms ${EASE}`;
      if (to === indexRef.current) {
        // Not moving: spring back.
        el.style.transition = slide;
        el.style.transform = "";
        window.setTimeout(() => {
          show(false);
          busy.current = false;
        }, MS);
        return;
      }
      const width = el.offsetWidth;
      show(true);
      el.style.transition = slide;
      el.style.transform = `translateX(${to > indexRef.current ? -width : width}px)`;
      window.setTimeout(
        () => {
          window.history.replaceState(window.history.state, "", PATHS[to]);
        },
        still.matches ? 0 : MS,
      );
      // If Next never reports the new address, do not stay stuck halfway.
      window.setTimeout(() => {
        if (busy.current && indexRef.current !== to) {
          el.style.transition = "none";
          el.style.transform = "";
          show(false);
          busy.current = false;
        }
      }, 3000);
    };

    // A tap on a tab: slide there.
    const onTab = (event: Event) => {
      const detail = (event as CustomEvent<{ href: string; handled: boolean }>)
        .detail;
      if (!PATHS.includes(detail.href as (typeof PATHS)[number])) return;
      detail.handled = true;
      const to = tabIndex(detail.href);
      if (to === indexRef.current || busy.current) return;
      busy.current = true;
      finish(to);
    };
    window.addEventListener(TAB_EVENT, onTab);

    let startX = 0;
    let startY = 0;
    let startT = 0;
    let mode: "idle" | "undecided" | "drag" = "idle";
    let dx = 0;

    const onStart = (event: TouchEvent) => {
      mode = "idle";
      if (!phone.matches || busy.current || event.touches.length !== 1) return;
      if (blocked(event.target)) return;
      // Only the page area: not the top bar or the tab bar.
      if ((event.target as Element).closest("[data-top-bar], [data-tab-bar]"))
        return;
      const t = event.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startT = event.timeStamp;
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
        if (Math.abs(mx) <= Math.abs(my) * 1.5) {
          mode = "idle";
          return;
        }
        mode = "drag";
        show(true);
      }
      if (event.cancelable) event.preventDefault();
      // On Hearth only a drag toward the left has somewhere to go; on Circle only toward the right.
      const ok = indexRef.current === 0 ? mx < 0 : mx > 0;
      dx = ok ? mx : mx / 5;
      el.style.transition = "none";
      el.style.transform = `translateX(${dx}px)`;
    };

    const onEnd = (event: TouchEvent) => {
      if (mode !== "drag") {
        mode = "idle";
        return;
      }
      mode = "idle";
      const here = indexRef.current;
      const ok = here === 0 ? dx < 0 : dx > 0;
      const speed = Math.abs(dx) / Math.max(1, event.timeStamp - startT);
      const far = Math.abs(dx) > el.offsetWidth * 0.3 || speed > 0.5;
      busy.current = true;
      finish(ok && far ? 1 - here : here);
    };

    const onCancel = () => {
      if (mode === "drag") {
        busy.current = true;
        finish(indexRef.current);
      }
      mode = "idle";
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onCancel);
    return () => {
      window.removeEventListener(TAB_EVENT, onTab);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, []);

  const panes = [hearth, circle];
  return (
    <div ref={wrap} className="relative">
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
