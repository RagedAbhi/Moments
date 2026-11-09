import type { ReactNode } from "react";
import type { NavBadges } from "./nav";
import { NavLinks } from "./nav-links";
import { TopBar } from "./top-bar";

/**
 * The frame for signed in pages (spec 0010 AC-1). A sticky top bar at every width: from 768px up it holds the
 * wordmark, the destinations and New Moment. Below that it holds the wordmark, and a floating translucent tab bar
 * sits at the bottom within thumb reach. The tab bar is the last item in a column that is at least one screen
 * tall, so it takes its own space and needs no padding on the content (that stays true at 200% text zoom). It
 * clears the iPhone home indicator.
 */
export function AppShell({
  children,
  previewNav = false,
  badges,
}: {
  children: ReactNode;
  previewNav?: boolean;
  /** Counts for nav items, as a promise so the page is not held up waiting for them. */
  badges?: Promise<NavBadges>;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <TopBar previewNav={previewNav} badges={badges} />

      <main data-app-main className="flex-1 py-4 md:py-8">
        {children}
      </main>

      <nav
        aria-label="Main"
        data-tab-bar
        className="sticky bottom-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 md:hidden"
      >
        <div className="mx-auto max-w-md rounded-2xl border border-border bg-material shadow-lg backdrop-blur-xl backdrop-saturate-150">
          <NavLinks variant="tab" preview={previewNav} badges={badges} />
        </div>
      </nav>
    </div>
  );
}
