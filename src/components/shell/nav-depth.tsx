"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { recordPageChange } from "@/lib/pager";
import { TAB_SWAP_FLAG } from "./tab-pager";

/** Sent after every page change, so the back swipe knows the earlier page has arrived. */
export const PAGE_CHANGED_EVENT = "moments:pathchanged";

/**
 * Counts the app's own page changes in `sessionStorage` (spec 0018 AC-30 f), because `history.length` cannot say
 * whether there is an earlier page of this app. A new page adds one, back takes one off, and the pager's own
 * `replaceState` between Hearth and Circle adds nothing. Renders nothing. It reads the address, so it must sit inside
 * a Suspense boundary (it does, in `AppShell`).
 */
export function NavDepth() {
  const pathname = usePathname();
  const first = useRef(true);
  const popped = useRef(false);

  useEffect(() => {
    const onPop = () => {
      popped.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const flags = window as unknown as Record<string, boolean>;
    let kind: "forward" | "back" | "tab" = "forward";
    if (flags[TAB_SWAP_FLAG]) {
      flags[TAB_SWAP_FLAG] = false;
      kind = "tab";
    } else if (popped.current) {
      kind = "back";
    }
    popped.current = false;
    try {
      recordPageChange(window.sessionStorage, kind);
    } catch {
      // Storage blocked: back falls back to the Hearth.
    }
    window.dispatchEvent(new Event(PAGE_CHANGED_EVENT));
  }, [pathname]);

  return null;
}
