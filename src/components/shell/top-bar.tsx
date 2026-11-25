import { Suspense } from "react";
import { ThemeSwitch } from "@/components/ui/theme-toggle";
import type { CurrentUser } from "@/lib/session";
import type { NavBadges } from "./nav";
import {
  BellLink,
  NavLinks,
  ProfileSettingsLink,
  SearchLink,
} from "./nav-links";
import { ProfileSlot } from "./profile-slot";
import { TopBarTitle, TopBarTitleFallback } from "./top-bar-title";

/**
 * Spec 0016 AC-1 to AC-3. Sticky, solid, with a thin bottom edge. Three zones: the logo on the left; in the centre
 * (from 768px up) Hearth and Circle; on the right the New Moment button (from 768px up), the theme switch (from 768px
 * up), search (opens the people search on Circle), the bell and your picture. Below 768px the destinations live in the tab bar (in `AppShell`), with New Moment as
 * its raised middle tab, and the theme switch is only in Settings.
 */
export function TopBar({
  previewNav = false,
  badges,
  user,
}: {
  previewNav?: boolean;
  badges?: Promise<NavBadges>;
  user?: Promise<CurrentUser | null>;
}) {
  return (
    <header
      data-top-bar
      className="sticky top-0 z-30 bg-background/55 pt-[env(safe-area-inset-top)] backdrop-blur-xl"
    >
      <div className="mx-auto grid h-14 w-full max-w-page grid-cols-[1fr_auto_1fr] items-center gap-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:h-16 md:pl-[max(1.5rem,env(safe-area-inset-left))] md:pr-[max(1.5rem,env(safe-area-inset-right))]">
        {/* The page name needs the address, so it loads inside Suspense; until then the Moments mark shows. */}
        <Suspense fallback={<TopBarTitleFallback />}>
          <TopBarTitle user={user} />
        </Suspense>
        <nav aria-label="Main" className="hidden h-full md:block">
          <NavLinks variant="top" preview={previewNav} badges={badges} />
        </nav>
        {/* Always the third column: below 768px the centre nav is hidden, and without this the group would slide into the middle. */}
        <div className="col-start-3 flex items-center justify-end gap-1 md:gap-2">
          <div className="hidden md:block">
            <NavLinks variant="action" preview={previewNav} />
          </div>
          <div className="hidden md:block">
            <ThemeSwitch />
          </div>
          {/* Phones: the same Light, Dark, Use device setting switch, as a round glass button beside search. */}
          <div className="md:hidden">
            <ThemeSwitch className="glass size-10! hover:bg-transparent" />
          </div>
          {/* Phones only: on wide screens your picture already turns into the Settings gear on your profile. */}
          <div className="md:hidden">
            <ProfileSettingsLink />
          </div>
          <SearchLink />
          <BellLink badges={badges} />
          {/* Design test: on phones your picture moved to the tab bar (You); wide screens keep it here. */}
          {user ? (
            <div className="hidden md:block">
              <Suspense
                fallback={<span aria-hidden="true" className="size-11" />}
              >
                <ProfileSlot user={user} />
              </Suspense>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
