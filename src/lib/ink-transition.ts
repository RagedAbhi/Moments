// Runs the theme change as ink spreading over the page (spec 0015). The browser freezes the old page and shows the
// new theme through a clip shape that grows from the pressed control (see ink-shape.ts for the shape).
// Every path that cannot or should not animate (reduced motion, no support) just applies the theme.

import { buildInk, type InkOrigin } from "@/lib/ink-shape";

export type { InkOrigin };

/** How long the ink takes to cover the screen. */
export const INK_DURATION_MS = 2600;

let current: ViewTransition | null = null;

/** The centre of a control on screen, in pixels from the top left of the viewport. */
export function originOf(element: Element): InkOrigin {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function canAnimate(): boolean {
  return (
    typeof document.startViewTransition === "function" &&
    typeof Element.prototype.animate === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Runs `apply` (which changes the theme) once. With an `origin`, and when the browser can, the change plays as
 * ink spreading from that point. A press during a run ends that run and starts a new one.
 */
export function changeThemeWithInk(
  apply: () => void,
  origin?: InkOrigin,
): void {
  let applied = false;
  const applyOnce = () => {
    if (applied) return;
    applied = true;
    apply();
  };
  current?.skipTransition();
  if (!origin || !canAnimate()) {
    applyOnce();
    return;
  }

  const root = document.documentElement;
  // Colour transitions are off while it runs (see globals.css), so the new picture is never taken mid blend.
  root.classList.add("theme-ink");
  const clear = () => {
    current = null;
    root.classList.remove("theme-ink");
  };
  let run: ViewTransition;
  try {
    run = document.startViewTransition(applyOnce);
  } catch {
    clear();
    applyOnce();
    return;
  }
  current = run;
  const frames = buildInk(root.clientWidth, root.clientHeight, origin);
  run.ready.then(
    () => {
      root.animate(
        { clipPath: frames },
        {
          duration: INK_DURATION_MS,
          easing: "linear",
          fill: "forwards",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    },
    () => {
      // Skipped or refused before it began: nothing to animate, the theme is still applied below.
    },
  );
  const done = () => {
    applyOnce(); // a skipped or failed run still runs its update, this is only a guard
    // A newer run owns the class; only the latest one clears it.
    if (current === run) clear();
  };
  run.finished.then(done, done);
}
