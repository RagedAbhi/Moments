import Link from "next/link";
import { Wordmark } from "@/components/ui/wordmark";
import type { NavBadges } from "./nav";
import { NavLinks } from "./nav-links";

/**
 * Spec 0010 AC-1. Sticky at the top at every width and clear of the iPhone top safe area. The wordmark links to
 * the Hearth. From 768px up the destinations and the New Moment button sit beside it. Below that the tab bar
 * (in `AppShell`) holds the destinations, so this bar shows only the wordmark.
 */
export function TopBar({
  previewNav = false,
  badges,
}: {
  previewNav?: boolean;
  badges?: Promise<NavBadges>;
}) {
  return (
    <header
      data-top-bar
      className="sticky top-0 z-30 border-b border-border bg-material pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150"
    >
      <div className="mx-auto flex min-h-14 w-full max-w-gallery items-center gap-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:pl-[max(1.5rem,env(safe-area-inset-left))] md:pr-[max(1.5rem,env(safe-area-inset-right))]">
        <Link href="/" aria-label="Moments, home" className="press -mx-1 inline-flex min-h-11 items-center rounded-md px-1">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden flex-1 items-center md:flex">
          <NavLinks variant="top" preview={previewNav} badges={badges} />
        </nav>
      </div>
    </header>
  );
}
