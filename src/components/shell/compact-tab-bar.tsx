"use client";

import { useEffect } from "react";

/**
 * Sets `data-tab-compact` on <html> while the person scrolls down and takes it off when they scroll up or reach the
 * top, so the phone tab bar can shrink the way Instagram's does. The styling is in globals.css.
 */
export function CompactTabBar() {
  useEffect(() => {
    const root = document.documentElement;
    let last = window.scrollY;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(window.scrollY, 0);
      const delta = y - last;
      if (y < 24) root.removeAttribute("data-tab-compact");
      else if (delta > 6) root.setAttribute("data-tab-compact", "");
      else if (delta < -6) root.removeAttribute("data-tab-compact");
      if (Math.abs(delta) > 6) last = y;
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      root.removeAttribute("data-tab-compact");
    };
  }, []);
  return null;
}
