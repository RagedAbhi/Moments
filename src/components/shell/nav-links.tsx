"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";
import { cn } from "@/lib/cn";
import { NAV, badgeText, navLabel, type NavBadges, type NavItem } from "./nav";

// Reads the nav list itself: icons are components, which cannot be passed from a server component.

const isActive = (pathname: string, href: string) =>
  href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);

/** The count bubble. Hidden from screen readers: the link's own label carries the number. */
function Badge({ count, className }: { count: number; className?: string }) {
  const text = badgeText(count);
  if (!text) return null;
  return (
    <span
      aria-hidden="true"
      data-badge
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold leading-5 text-accent-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}

/**
 * `top` is the desktop bar's link row; `tab` is the phone tab bar. `preview` shows every destination
 * even if its feature is not built yet (the styleguide uses it to show the full bar). `badges` is a
 * promise of counts by href; each counted item shows without a count until the promise resolves.
 */
export function NavLinks({
  variant,
  preview = false,
  badges,
}: {
  variant: "top" | "tab";
  preview?: boolean;
  badges?: Promise<NavBadges>;
}) {
  const pathname = usePathname();
  const items = NAV.filter((item) => preview || item.enabled);

  const renderItem = (item: NavItem, count: number) => {
    const active = isActive(pathname, item.href);
    return variant === "top" ? (
      <TopItem item={item} active={active} count={count} />
    ) : (
      <TabItem item={item} active={active} count={count} />
    );
  };

  return (
    <ul
      className={
        variant === "top"
          ? "flex items-center gap-1"
          : "flex w-full items-stretch justify-around"
      }
    >
      {items.map((item) => (
        <li
          key={item.href}
          className={variant === "tab" ? "flex flex-1 justify-center" : undefined}
        >
          {badges && item.href === "/circle" ? (
            <Suspense fallback={renderItem(item, 0)}>
              <Counted
                promise={badges}
                href={item.href}
                render={(count) => renderItem(item, count)}
              />
            </Suspense>
          ) : (
            renderItem(item, 0)
          )}
        </li>
      ))}
    </ul>
  );
}

function Counted({
  promise,
  href,
  render,
}: {
  promise: Promise<NavBadges>;
  href: string;
  render: (count: number) => React.ReactNode;
}) {
  return <>{render(use(promise)[href] ?? 0)}</>;
}

function TopItem({
  item: { label, href, icon: Icon },
  active,
  count,
}: {
  item: NavItem;
  active: boolean;
  count: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={count > 0 ? navLabel(label, count) : undefined}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-medium",
        "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
        active ? "text-accent" : "text-foreground hover:bg-border",
      )}
    >
      <Icon className="size-5" />
      {label}
      <Badge count={count} />
    </Link>
  );
}

function TabItem({
  item: { label, href, icon: Icon, primary },
  active,
  count,
}: {
  item: NavItem;
  active: boolean;
  count: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={count > 0 ? navLabel(label, count) : undefined}
      className={cn(
        "flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-xs font-medium",
        active ? "text-accent" : "text-muted",
      )}
    >
      {primary ? (
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Icon className="size-6" />
        </span>
      ) : (
        <span className="relative inline-flex">
          <Icon className="size-6" />
          <Badge count={count} className="absolute -right-3 -top-1.5" />
        </span>
      )}
      <span className={cn(primary && "sr-only")}>{label}</span>
    </Link>
  );
}
