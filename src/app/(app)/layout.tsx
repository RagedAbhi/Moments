import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { getNavBadges } from "@/lib/nav-badges";
import { getCurrentUser } from "@/lib/session";

// Signed in pages live in this route group (the folder name is not part of the URL). `modal` is the sheet slot
// (design test): New Moment and Search opened from inside the app draw over the current page.
export default function AppLayout({
  children,
  modal,
}: {
  children: ReactNode;
  modal: ReactNode;
}) {
  // Not awaited: the nav resolves it inside its own Suspense boundary, so pages are not held up.
  return (
    <>
      <AppShell badges={getNavBadges()} user={getCurrentUser()}>
        {children}
      </AppShell>
      {modal}
    </>
  );
}
