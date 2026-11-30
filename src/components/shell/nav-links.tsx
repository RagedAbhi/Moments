"use client";

import { TAB_EVENT } from "./tab-pager";
import { useTabPath } from "./tab-store";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { BellIcon, SearchIcon, SettingsIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import {
  BADGED_HREFS,
  NAV,
  badgeText,
  navLabel,
  type NavBadges,
  type NavItem,
} from "./nav";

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
        "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-xs font-semibold leading-4 text-accent-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}

/**
 * `top` is the centre links in the desktop top bar; `action` is the New Moment button on its right; `tab` is the phone tab bar. `preview` shows every destination
 * even if its feature is not built yet (the styleguide uses it to show the full bar). `badges` is a
 * promise of counts by href; each counted item shows without a count until the promise resolves.
 */
type NavLinksProps = {
  variant: "top" | "tab" | "action";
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
  return <NavList {...props} pathname={useTabPath(usePathname())} />;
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

  const primary = items.find((i) => i.primary);

  // The New Moment button, in the right zone of the top bar. Icon only below 1024px, as before.
  if (variant === "action") {
    if (!primary) return null;
    return (
      <Link
        href={primary.href}
        aria-label={primary.label}
        aria-current={isActive(pathname, primary.href) ? "page" : undefined}
        className={buttonClass(
          "primary",
          false,
          "whitespace-nowrap px-3 lg:px-4",
        )}
      >
        <primary.icon className="size-5" />
        <span className="hidden whitespace-nowrap lg:inline">
          {primary.label}
        </span>
      </Link>
    );
  }

  // Top bar centre: Hearth and Circle (spec 0016 AC-1).
  return (
    <ul className="flex h-full items-stretch gap-1">
      {items
        .filter((i) => i !== primary && !i.tabOnly)
        .map((item) => (
          <li key={item.href} className="flex">
            {renderRow(item)}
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

/** Hearth and Circle slide in place when the pager is on screen (see tab-pager.tsx); anywhere else the link works as normal. */
function tabClick(href: string) {
  return (event: React.MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.button !== 0
    )
      return;
    const detail = { href, handled: false };
    window.dispatchEvent(new CustomEvent(TAB_EVENT, { detail }));
    if (detail.handled) event.preventDefault();
  };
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
      onClick={tabClick(href)}
      transitionTypes={["tab"]}
      aria-current={active ? "page" : undefined}
      aria-label={navLabel(label, count)}
      title={label}
      className={cn(
        "press relative flex items-center gap-3 px-2.5 text-sm font-medium lg:px-3",
        "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
        "text-foreground",
      )}
    >
      <span className="relative inline-flex">
        <Icon className="size-5" />
        <Badge count={count} className="absolute -right-2 -top-2" />
      </span>
      <span className="hidden lg:inline">{label}</span>
      {active ? (
        <span
          aria-hidden="true"
          data-active-line
          className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent"
        />
      ) : null}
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
  // Design test: a flat bar. The page you are on is in the foreground color, the rest muted; the plus is a flat
  // 44px accent circle that sits inside the bar. A tab change crossfades (the `tab` view transition type).
  return (
    <Link
      href={href}
      onClick={tabClick(href)}
      transitionTypes={primary ? undefined : ["tab"]}
      aria-current={active ? "page" : undefined}
      aria-label={count > 0 ? navLabel(label, count) : undefined}
      className={cn(
        "press tab-link relative flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 text-center text-label font-medium tracking-normal transition-colors duration-200 ease-out",
        active ? "glow-accent-text text-accent" : "text-muted",
      )}
    >
      {primary ? (
        // The raised plus: a 56px circle that rises past the bar's top line, with a ring in the page color so it
        // reads as cut out of the bar. Negative margins keep the bar the same height as without it.
        <span className="-mb-2 -mt-6 inline-flex size-14 items-center justify-center rounded-full plus-glow bg-foreground text-background">
          <Icon className="size-7" />
        </span>
      ) : (
        <span className={cn("relative inline-flex", active && "glow-icon")}>
          <Icon className="size-[22px]" />
          <Badge count={count} className="absolute -right-3 -top-1.5" />
        </span>
      )}
      <span className={cn("tab-label", primary && "sr-only")}>{label}</span>
      {active && !primary ? (
        <span
          aria-hidden="true"
          className="glow-dot absolute bottom-0.5 size-1 rounded-full bg-accent"
        />
      ) : null}
    </Link>
  );
}

/**
 * Spec 0016 AC-2. The bell, top left. It carries the unread count in its name, and the number on a small badge.
 * Not part of the centre list, so it stays in reach on a phone too.
 */
/** Design test: opens the search screen (a full screen sheet over the current page) for Moments, places and people. */
export function SearchLink() {
  return (
    <Link
      href="/search"
      aria-label="Search"
      title="Search"
      className={cn(
        "press glass relative inline-flex size-10 items-center justify-center rounded-full",
        "transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised",
        "text-foreground",
      )}
    >
      <SearchIcon className="size-[18px]" />
    </Link>
  );
}

export function BellLink({ badges }: { badges?: Promise<NavBadges> }) {
  return (
    <Suspense fallback={<BellBody pathname={null} count={0} />}>
      <PathAwareBell badges={badges} />
    </Suspense>
  );
}

function PathAwareBell({ badges }: { badges?: Promise<NavBadges> }) {
  const pathname = usePathname();
  return badges ? (
    <Suspense fallback={<BellBody pathname={pathname} count={0} />}>
      <Counted
        promise={badges}
        href="/notifications"
        render={(count) => <BellBody pathname={pathname} count={count} />}
      />
    </Suspense>
  ) : (
    <BellBody pathname={pathname} count={0} />
  );
}

function BellBody({
  pathname,
  count,
}: {
  pathname: string | null;
  count: number;
}) {
  const active = isActive(pathname, "/notifications");
  return (
    <Link
      href="/notifications"
      transitionTypes={["nav-forward"]}
      aria-current={active ? "page" : undefined}
      aria-label={navLabel("Notifications", count)}
      title="Notifications"
      className={cn(
        "press glass relative inline-flex size-10 items-center justify-center rounded-full",
        "transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised",
        "text-foreground",
      )}
    >
      <span className="relative inline-flex">
        <BellIcon className="size-[18px]" />
        <Badge count={count} className="absolute -right-2 -top-2" />
      </span>
    </Link>
  );
}

/** Spec 0016 AC-2, AC-4. Your picture, top right, opens your profile. On the profile page itself it becomes the Settings gear. */
export function ProfileLink({
  user,
}: {
  user: { id: string; displayName: string };
}) {
  return (
    <Suspense fallback={<ProfileBody user={user} active={false} />}>
      <PathAwareProfile user={user} />
    </Suspense>
  );
}

function PathAwareProfile({
  user,
}: {
  user: { id: string; displayName: string };
}) {
  const pathname = usePathname();
  return (
    <ProfileBody
      user={user}
      active={
        pathname === "/profile" || (pathname?.startsWith("/settings") ?? false)
      }
    />
  );
}

function ProfileBody({
  user,
  active,
}: {
  user: { id: string; displayName: string };
  active: boolean;
}) {
  if (active) {
    return (
      <Link
        href="/settings"
        aria-label="Settings"
        title="Settings"
        className="press inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised hover:text-foreground"
      >
        <SettingsIcon className="size-6" />
      </Link>
    );
  }
  return (
    <Link
      href="/profile"
      aria-label="Your profile"
      title="Your profile"
      className="press inline-flex size-11 items-center justify-center rounded-full transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised"
    >
      <Avatar
        id={user.id}
        displayName={user.displayName}
        size={36}
        labelled={false}
      />
    </Link>
  );
}

/**
 * Design test: the Settings gear sits in the top bar, but only on your own profile (the You tab). The address is only
 * known at request time on some pages, so it reads it inside Suspense and shows nothing until then.
 */
export function ProfileSettingsLink() {
  return (
    <Suspense fallback={null}>
      <PathAwareSettingsLink />
    </Suspense>
  );
}

function PathAwareSettingsLink() {
  const pathname = usePathname();
  if (pathname !== "/profile") return null;
  return (
    <Link
      href="/settings"
      transitionTypes={["nav-forward"]}
      aria-label="Settings"
      title="Settings"
      className="press glass relative inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors duration-(--duration-fast) ease-(--ease-soft)"
    >
      <SettingsIcon className="size-[18px]" />
    </Link>
  );
}
