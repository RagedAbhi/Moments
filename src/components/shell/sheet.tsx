"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

// Design test (album look): New Moment and Search open as sheets over the page you were on (an intercepted route in
// the `@modal` slot). The page stays behind, dimmed. Closing slides the sheet down, then goes back in history, so
// the phone's back gesture and the address bar agree with what you see.

type SheetApi = {
  /** Slides the sheet away, then runs `after` (default: go back to the page underneath). */
  close: (after?: () => void) => void;
};

const SheetContext = createContext<SheetApi | null>(null);

/** Inside a sheet, its controls; on a full page, null. */
export function useSheet(): SheetApi | null {
  return use(SheetContext);
}

const CLOSE_MS = 280;

type SheetProps = {
  children: ReactNode;
  label: string;
  /** Search covers the whole screen; New Moment leaves a strip of the page showing at the top. */
  full?: boolean;
};

/**
 * With Cache Components, Next hides a page you leave instead of unmounting it, and keeps its state. A closed sheet
 * would come back still "closing" (off screen), and the composer would keep the last Moment's reserved id. Keying by
 * `bfcacheId` gives every fresh opening (a push) a brand new sheet and composer, while back and forward still restore.
 */
export function Sheet(props: SheetProps) {
  const { bfcacheId } = useRouter();
  return <SheetPanel key={bfcacheId} {...props} />;
}

function SheetPanel({ children, label, full = false }: SheetProps) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);

  const close = useCallback(
    (after?: () => void) => {
      if (closingRef.current) return;
      closingRef.current = true;
      setClosing(true);
      const reduce = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      window.setTimeout(
        () => (after ? after() : router.back()),
        reduce ? 0 : CLOSE_MS,
      );
    },
    [router],
  );

  useEffect(() => {
    const html = document.documentElement;
    html.dataset.sheetOpen = "true";
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete html.dataset.sheetOpen;
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [close]);

  return (
    <SheetContext value={{ close }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="fixed inset-0 z-50"
      >
        <div
          aria-hidden="true"
          onClick={() => close()}
          className={cn(
            "absolute inset-0 bg-black/55",
            closing ? "sheet-backdrop-out" : "sheet-backdrop-in",
          )}
        />
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 flex flex-col overflow-hidden bg-background shadow-elevation-2",
            full
              ? "top-0 pt-[env(safe-area-inset-top)]"
              : "top-[calc(env(safe-area-inset-top)+1.75rem)] rounded-t-2xl md:inset-x-auto md:left-1/2 md:top-[6vh] md:w-[min(36rem,100%)] md:-translate-x-1/2 md:rounded-2xl md:bottom-[6vh]",
            full &&
              "md:inset-x-auto md:left-1/2 md:w-[min(40rem,100%)] md:-translate-x-1/2",
            closing ? "sheet-panel-out" : "sheet-panel-in",
          )}
        >
          {full ? null : (
            <div
              aria-hidden="true"
              className="flex shrink-0 justify-center pt-2"
            >
              <span className="h-1 w-9 rounded-full bg-border-strong/50" />
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {children}
          </div>
        </div>
      </div>
    </SheetContext>
  );
}
