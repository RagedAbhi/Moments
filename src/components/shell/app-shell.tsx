import { Suspense, type ReactNode } from "react";
import type { CurrentUser } from "@/lib/session";
import type { NavBadges } from "./nav";
import { NavLinks } from "./nav-links";
import { CompactTabBar } from "./compact-tab-bar";
import { HomeSurface } from "./home-surface";
import { NavDepth } from "./nav-depth";
import { SwipePages } from "./swipe-pages";
import { TopBar } from "./top-bar";

/**
 * The frame for signed in pages (spec 0010 AC-1, spec 0012). A sticky top bar at every width: from 768px up it
 * holds the wordmark, the destinations, New Moment and the account menu. Below that it holds the wordmark, and a
 * solid tab bar sits at the bottom within thumb reach. The tab bar is the last item in a column that is at least one screen
 * tall, so it takes its own space and needs no padding on the content (that stays true at 200% text zoom). It
 * clears the iPhone home indicator.
 */
export function AppShell({
  children,
  previewNav = false,
  badges,
  user,
}: {
  children: ReactNode;
  previewNav?: boolean;
  /** Counts for nav items, as a promise so the page is not held up waiting for them. */
  badges?: Promise<NavBadges>;
  /** The signed in person, as a promise, for the account menu in the top bar. */
  user?: Promise<CurrentUser | null>;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col overflow-x-clip">
      <Suspense fallback={null}>
        <NavDepth />
      </Suspense>
      <HomeSurface />
      <CompactTabBar />
      <TopBar previewNav={previewNav} badges={badges} user={user} />

      <SwipePages className="flex-1 py-4 md:py-8">{children}</SwipePages>

      <nav
        aria-label="Main"
        data-tab-bar
        className="sticky bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 md:hidden"
      >
        <div className="glass-strong tabbar-glow mx-auto max-w-md rounded-full px-1">
          <NavLinks variant="tab" preview={previewNav} badges={badges} />
        </div>
      </nav>
    </div>
  );
}
