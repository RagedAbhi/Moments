import { ViewTransition, type ReactNode } from "react";

// Design test (album look): the view transition types a navigation may carry, each mapped to the CSS class of the
// same name in globals.css. A navigation with no type (browser back, a refresh, a Suspense reveal) does not animate.
const MOTION = {
  "nav-forward": "nav-forward",
  "nav-back": "nav-back",
  tab: "tab",
  "sheet-up": "sheet-up",
  "sheet-down": "sheet-down",
  default: "none",
};

/**
 * Wraps a page's content so it slides, fades or rises when you move to or from it. It goes in each page file, not a
 * layout, because a layout stays on screen between pages and so never enters or exits.
 */
export function PageMotion({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={MOTION} exit={MOTION} default="none">
      {children}
    </ViewTransition>
  );
}
