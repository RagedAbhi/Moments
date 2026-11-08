import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/wordmark";
import type { NavBadges } from "./nav";
import { NavLinks } from "./nav-links";
import { PageContainer } from "./page-container";

/**
 * The frame for signed in pages: a top bar from 768px up, a bottom tab bar below that.
 * The tab bar is the last item in a column that is at least one screen tall, so it takes its own
 * space and needs no padding on the content (that stays true at 200% text zoom). Its height grows
 * if the labels wrap, and it clears the iPhone home indicator.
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
      <header className="sticky top-0 z-30 hidden border-b border-border bg-background pt-[env(safe-area-inset-top)] md:block">
        <PageContainer
          width="wide"
          className="flex min-h-16 items-center justify-between gap-4"
        >
          <Link href="/" aria-label="Moments, home" className="rounded-md">
            <Wordmark />
          </Link>
          <nav aria-label="Main">
            <NavLinks variant="top" preview={previewNav} badges={badges} />
          </nav>
        </PageContainer>
      </header>

      <main className="flex-1 py-6 md:py-10">{children}</main>

      <nav
        aria-label="Main"
        data-tab-bar
        className="sticky bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden"
      >
        <NavLinks variant="tab" preview={previewNav} badges={badges} />
      </nav>
    </div>
  );
}
