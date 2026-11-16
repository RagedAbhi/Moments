"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

// A menu built on the browser Popover API (spec 0012). The browser gives outside click, Escape, top layer
// stacking and focus return. Arrow keys, Home, End, Tab and positioning are ours.

const noopSubscribe = () => () => {};
const hasPopover = () =>
  typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
// The server and the first client render both assume support, so there is no hydration mismatch.
const hasPopoverServer = () => true;

const ITEM_SELECTOR = '[role="menuitem"],[role="menuitemradio"]';

const itemClass = (tone: "default" | "danger") =>
  cn(
    "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-medium",
    "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
    "hover:bg-raised focus-visible:bg-raised focus-visible:outline-offset-[-2px]",
    tone === "danger" ? "text-danger" : "text-foreground",
  );

export function DropdownMenu({
  label,
  trigger,
  children,
  fallbackHref,
  triggerClassName,
}: {
  /** The trigger's accessible name, for example "Account menu". */
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  /** Where the trigger goes when the browser has no Popover API. */
  fallbackHref: string;
  triggerClassName?: string;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const supported = useSyncExternalStore(
    noopSubscribe,
    hasPopover,
    hasPopoverServer,
  );

  const items = useCallback(
    () =>
      Array.from(
        panel.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [],
      ),
    [],
  );

  const close = useCallback(() => {
    try {
      panel.current?.hidePopover();
    } catch {
      // Already closed.
    }
  }, []);

  // Close when the window changes shape or the page scrolls under the panel.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const onResize = () => close();
    const onScroll = (event: Event) => {
      if (!el.contains(event.target as Node)) close();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [close]);

  if (!supported) {
    return (
      <Link href={fallbackHref} aria-label={label} className={triggerClassName}>
        {trigger}
      </Link>
    );
  }

  const place = () => {
    const el = panel.current;
    const anchor = button.current;
    if (!el || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const width = el.offsetWidth;
    const margin = 8;
    const right = Math.max(margin, window.innerWidth - rect.right);
    const left = Math.min(
      Math.max(margin, window.innerWidth - right - width),
      window.innerWidth - width - margin,
    );
    el.style.top = `${rect.bottom + 8}px`;
    el.style.left = `${Math.max(margin, left)}px`;
    el.style.right = "auto";
    el.style.maxHeight = `calc(100dvh - ${rect.bottom + 8 + margin}px)`;
  };

  const onToggle = (event: Event & { newState?: string }) => {
    const open = event.newState === "open";
    button.current?.setAttribute("aria-expanded", String(open));
    if (open) {
      place();
      items()[0]?.focus();
    } else if (
      panel.current?.contains(document.activeElement) ||
      document.activeElement === document.body
    ) {
      button.current?.focus();
    }
  };

  const onPanelKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (index + 1) % list.length;
    else if (event.key === "ArrowUp")
      next = (index <= 0 ? list.length : index) - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    else if (event.key === "Tab") {
      close();
      return;
    }
    if (next !== null && list.length > 0) {
      event.preventDefault();
      list[next]?.focus();
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded="false"
        aria-controls={id}
        popoverTarget={id}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            panel.current?.showPopover();
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onToggle={onToggle as never}
        onKeyDown={onPanelKey}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest(ITEM_SELECTOR)) close();
        }}
        className="fixed inset-auto m-0 w-64 max-w-[calc(100vw-1rem)] overflow-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-elevation-2"
      >
        {children}
      </div>
    </>
  );
}

/** A menu row that goes somewhere. */
export function DropdownLink({
  href,
  tone = "default",
  children,
  ...rest
}: Omit<ComponentProps<typeof Link>, "className" | "role"> & {
  tone?: "default" | "danger";
}) {
  return (
    <Link href={href} role="menuitem" className={itemClass(tone)} {...rest}>
      {children}
    </Link>
  );
}

/** A menu row that does something. */
export function DropdownButton({
  tone = "default",
  children,
  type = "button",
  ...rest
}: Omit<ComponentProps<"button">, "className" | "role"> & {
  tone?: "default" | "danger";
}) {
  return (
    <button type={type} role="menuitem" className={itemClass(tone)} {...rest}>
      {children}
    </button>
  );
}

/** One choice out of a few (for example the theme). */
export function DropdownRadio({
  checked,
  children,
  ...rest
}: Omit<ComponentProps<"button">, "className" | "role" | "type"> & {
  checked: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className={cn(itemClass("default"), checked && "text-accent")}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A form inside the menu, for a Server Action such as Sign out. */
export function DropdownForm({
  action,
  children,
}: {
  action: () => void | Promise<void>;
  children: ReactNode;
}) {
  return (
    <form action={action} role="none">
      {children}
    </form>
  );
}

/** A heading block at the top of a menu. Not focusable. */
export function DropdownHeader({ children }: { children: ReactNode }) {
  return (
    <div role="none" className="border-b border-border px-3 pb-2 pt-2">
      {children}
    </div>
  );
}

export function DropdownSeparator() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}
