"use client";

import { useEffect } from "react";
import { THEME_COLORS, preferenceFromCookie, resolve } from "@/lib/theme";

/**
 * While the saved choice is `system`, follows a change of the device's light or dark setting
 * (spec 0018 AC-6). With `light` or `dark` the listener does nothing. Renders nothing.
 */
export function ThemeSync() {
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (preferenceFromCookie(document.cookie) !== "system") return;
      const theme = resolve("system", query.matches);
      document.documentElement.setAttribute("data-theme", theme);
      document
        .querySelector('meta[name="theme-color"][data-moments]')
        ?.setAttribute("content", THEME_COLORS[theme]);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return null;
}
