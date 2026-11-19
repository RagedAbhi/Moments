"use client";

import { useEffect } from "react";

/**
 * Tells the page how tall the on screen keyboard is, as `--kb-inset` on <html> (0px when it is closed).
 * iPhone Safari keeps the layout the same size when the keyboard opens and draws the keyboard on top, so bars that
 * stick to the bottom (the Echo bar, the Share bar) and bottom sheets use this to move up out of the way.
 * It does nothing while the page is pinch zoomed. Renders nothing.
 */
export function KeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const update = () => {
      const inset =
        vv.scale > 1.01
          ? 0
          : Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      // Small differences are browser toolbars, not a keyboard.
      root.style.setProperty("--kb-inset", inset > 80 ? `${Math.round(inset)}px` : "0px");
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      root.style.removeProperty("--kb-inset");
    };
  }, []);
  return null;
}
