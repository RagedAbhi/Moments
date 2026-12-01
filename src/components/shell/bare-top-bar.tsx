"use client";

import { useEffect } from "react";

/**
 * Design test: on phones, the top bar on your own profile (the You tab) has no visible bar, title, search or bell,
 * only the Settings gear floating over the page. Same pattern as `HideChrome`: an effect sets `data-bare-top` on
 * <html> and takes it off when the page goes away (a marker element would linger on a page kept hidden by Cache
 * Components). The rules are in globals.css.
 */
export function BareTopBar() {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-bare-top", "");
    return () => root.removeAttribute("data-bare-top");
  }, []);
  return null;
}
