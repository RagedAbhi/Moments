"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";
import { cn } from "@/lib/cn";
import { BADGED_HREFS, NAV, badgeText, navLabel, type NavBadges, type NavItem } from "./nav";

// Reads the nav list itself: icons are components, which cannot be passed from a server component.

const isActive = (pathname: string | null, href: string) =>
  pathname === null
    ? false
    : href === "/"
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
 * `top` is the links in the desktop top bar; `tab` is the phone tab bar. `preview` shows every destination
 * even if its feature is not built yet (the styleguide uses it to show the full bar). `badges` is a
 * promise of counts by href; each counted item shows without a count until the promise resolves.
 */
type NavLinksProps = {
  variant: "top" | "tab";
  preview?: boolean;
  badges?: Promise<NavBadges>;
};

/**
 * On a page whose address has a part unknown at build time (a Moment's id), the current path is
 * only known at request time. Until then the links show without the highlighted one.
 */
export function NavLinks(props: NavLinksProps) {
  return (
    <Suspense fallback={<NavList {...props} pathname={null} />}>
      <PathAwareNavList {...props} />
    </Suspense>
  );
}

function PathAwareNavList(props: NavLinksProps) {
  return <NavList {...props} pathname={usePathname()} />;
}

function NavList({
  variant,
  preview = false,
  badges,
  pathname,
}: NavLinksProps & { pathname: string | null }) {
  const items = NAV.filter((item) => preview || item.enabled);

  const renderItem = (item: NavItem, count: number) => {
    const active = isActive(pathname, item.href);
    return variant === "top" ? (
      <TopItem item={item} active={active} count={count} />
    ) : (
      <TabItem item={item} active={active} count={count} />
    );
  };

  const renderRow = (item: NavItem) =>
    badges && BADGED_HREFS.includes(item.href) ? (
      <Suspense fallback={renderItem(item, 0)}>
        <Counted
          promise={badges}
          href={item.href}
          render={(count) => renderItem(item, count)}
        />
      </Suspense>
    ) : (
      renderItem(item, 0)
    );

  if (variant === "tab") {
    return (
      <ul className="flex w-full items-stretch justify-around">
        {items.map((item) => (
          <li key={item.href} className="flex flex-1 justify-center">
            {renderRow(item)}
          </li>
        ))}
      </ul>
    );
  }

  // Top bar: the destinations on the left, the one primary action (New Moment) on the right.
  const primary = items.find((i) => i.primary);
  const links = items.filter((i) => i !== primary);
  return (
    <>
      <ul className="flex items-center gap-1">
        {links.map((item) => (
          <li key={item.href}>{renderRow(item)}</li>
        ))}
      </ul>
      {primary ? (
        <Link
          href={primary.href}
          aria-current={isActive(pathname, primary.href) ? "page" : undefined}
          className="press ml-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 font-semibold text-accent-foreground transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-accent-hover"
        >
          <primary.icon className="size-5" />
          {primary.label}
        </Link>
      ) : null}
    </>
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
        "press flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium",
        "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
        active
          ? "bg-border text-foreground underline decoration-accent decoration-2 underline-offset-8"
          : "text-muted hover:bg-border hover:text-foreground",
      )}
    >
      <Icon className={cn("size-5", active && "text-accent")} />
      <span className="flex-1">{label}</span>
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
        "press flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-xs font-medium",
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
