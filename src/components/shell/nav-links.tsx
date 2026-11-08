"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { NAV } from "./nav";

// Reads the nav list itself: icons are components, which cannot be passed from a server component.

const isActive = (pathname: string, href: string) =>
  href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);

/**
 * `top` is the desktop bar's link row; `tab` is the phone tab bar. `preview` shows every destination
 * even if its feature is not built yet (the styleguide uses it to show the full bar).
 */
export function NavLinks({
  variant,
  preview = false,
}: {
  variant: "top" | "tab";
  preview?: boolean;
}) {
  const pathname = usePathname();
  const items = NAV.filter((item) => preview || item.enabled);

  if (variant === "top") {
    return (
      <ul className="flex items-center gap-1">
        {items.map(({ label, href, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-medium",
                  "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
                  active ? "text-accent" : "text-foreground hover:bg-border",
                )}
              >
                <Icon className="size-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="flex w-full items-stretch justify-around">
      {items.map(({ label, href, icon: Icon, primary }) => {
        const active = isActive(pathname, href);
        return (
          <li key={href} className="flex flex-1 justify-center">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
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
                <Icon className="size-6" />
              )}
              <span className={cn(primary && "sr-only")}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
