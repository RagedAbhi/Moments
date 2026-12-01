import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { getNavBadges } from "@/lib/nav-badges";
import { getCurrentUser } from "@/lib/session";

// Signed in pages live in this route group (the folder name is not part of the URL). The sheet slot (`@modal`) is
// rendered by the root layout.
export default function AppLayout({ children }: { children: ReactNode }) {
  // Not awaited: the nav resolves it inside its own Suspense boundary, so pages are not held up.
  return (
    <AppShell badges={getNavBadges()} user={getCurrentUser()}>
      {children}
    </AppShell>
  );
}
