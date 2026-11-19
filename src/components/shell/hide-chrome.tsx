"use client";

import { useEffect } from "react";

/**
 * Hides the top bar and tab bar on phones while this page is showing (spec 0018: New Moment and a Moment page).
 * It sets `data-hide-chrome` on <html> and takes it off again when the page goes away. This is an effect, not a
 * marker element, on purpose: with Cache Components the page you left stays in the document, hidden, and a
 * `:has()` rule would still find its marker. An effect is cleaned up when the page is hidden.
 */
export function HideChrome() {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-hide-chrome", "");
    return () => root.removeAttribute("data-hide-chrome");
  }, []);
  return null;
}
