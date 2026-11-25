import { ViewTransition, type ReactNode } from "react";

// Design test (album look): the view transition types a navigation may carry, each mapped to the CSS class of the
// same name in globals.css. A link that names no direction gets `page`, a quick fade with a small rise, so no page
// change is a hard cut. Opening a Moment slides (`nav-forward`), Back slides out (`nav-back`), tabs crossfade (`tab`).
const MOTION = {
  "nav-forward": "nav-forward",
  "nav-back": "nav-back",
  tab: "tab",
  "sheet-up": "sheet-up",
  "sheet-down": "sheet-down",
  default: "page",
};

/**
 * Every signed in page is wrapped once, in `src/app/(app)/template.tsx`. A template is created again on each page
 * change (a layout is not), so the old page exits and the new one enters.
 */
export function PageMotion({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={MOTION} exit={MOTION} default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * Wraps a page's content inside its Suspense boundary, so the real content fades up over the skeleton instead of
 * snapping in when the server answers.
 */
export function Reveal({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="reveal" default="none">
      {children}
    </ViewTransition>
  );
}
