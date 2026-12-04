"use client";

import { usePathname } from "next/navigation";
import { Suspense, useLayoutEffect, useRef } from "react";
import { useTabPath } from "./tab-store";

/**
 * Home has its own page color (see `globals.css`). This hidden mark switches that on. It follows the address
 * and sits in the shell, so it is already in the server's HTML: the loading screen looks like Home from the first
 * paint, not like the other pages for a moment.
 */
export function HomeSurface() {
  return (
    <Suspense fallback={null}>
      <Mark />
    </Suspense>
  );
}

function Mark() {
  const isHome = useTabPath(usePathname()) === "/";
  const ref = useRef<HTMLSpanElement>(null);

  // Next may hide a whole layout instead of removing it (leaving for a signed out page). The cleanup runs then, so a
  // hidden shell never keeps the style on.
  useLayoutEffect(() => {
    const el = ref.current;
    el?.toggleAttribute("data-home-page", isHome);
    return () => el?.removeAttribute("data-home-page");
  }, [isHome]);

  return <span ref={ref} hidden data-home-page={isHome ? "" : undefined} />;
}
