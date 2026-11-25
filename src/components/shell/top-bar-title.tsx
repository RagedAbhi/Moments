"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { use } from "react";
import { BackButton } from "@/components/post/back-button";
import { Wordmark } from "@/components/ui/wordmark";
import type { CurrentUser } from "@/lib/session";
import { useTabPath } from "./tab-store";

type Entry = { title: string; back?: string };

// The left of the top bar names the page. A main page shows the camera mark and its name; a page you opened from
// another shows a back arrow and its name. Any other address keeps the Moments mark.
const PAGES: Record<string, Entry> = {
  "/circle": { title: "Circle" },
  "/journal": { title: "Journal" },
  "/search": { title: "Search", back: "/" },
  "/profile/circle": { title: "Your Circle", back: "/profile" },
  "/profile": { title: "You" },
  "/notifications": { title: "Notifications", back: "/" },
  "/settings": { title: "Settings", back: "/profile" },
  "/settings/appearance": { title: "Appearance", back: "/settings" },
  "/settings/devices": { title: "Devices", back: "/settings" },
  "/settings/install": { title: "Install Moments", back: "/settings" },
  "/settings/email": { title: "Email address", back: "/settings" },
  "/settings/password": { title: "Change password", back: "/settings" },
  "/settings/invite": { title: "Invite someone", back: "/settings" },
  "/settings/profile": { title: "Edit profile", back: "/settings" },
};

const TITLE = "font-serif text-xl font-semibold tracking-tight";

/** The Moments mark, shown before the address is known and on pages with no name of their own. */
export function TopBarTitleFallback() {
  return (
    <Link
      href="/"
      aria-label="Moments, home"
      className="title-in press -mx-1 inline-flex min-h-11 items-center justify-self-start rounded-md px-1"
    >
      <Wordmark />
    </Link>
  );
}

/**
 * `user` (design test): your own profile is titled with your username instead of "You". It is a promise from the
 * server, read inside the top bar's Suspense boundary.
 */
export function TopBarTitle({ user }: { user?: Promise<CurrentUser | null> }) {
  const pathname = useTabPath(usePathname());
  const path = pathname ? pathname.replace(/\/$/, "") || "/" : null;
  const entry = path ? PAGES[path] : undefined;

  if (!entry) return <TopBarTitleFallback />;
  if (path === "/profile" && user) return <ProfileTitle user={user} />;

  if (entry.back) {
    return (
      <div className="title-in flex min-w-0 items-center gap-1 justify-self-start">
        <BackButton fallback={entry.back} />
        <span className={TITLE}>{entry.title}</span>
      </div>
    );
  }

  return (
    <div className="title-in inline-flex min-h-11 items-center gap-2 justify-self-start">
      <span className={TITLE}>{entry.title}</span>
    </div>
  );
}

function ProfileTitle({ user }: { user: Promise<CurrentUser | null> }) {
  const current = use(user);
  return (
    <div className="title-in inline-flex min-h-11 min-w-0 items-center gap-2 justify-self-start">
      <span className={`${TITLE} truncate`}>{current?.username ?? "You"}</span>
    </div>
  );
}
