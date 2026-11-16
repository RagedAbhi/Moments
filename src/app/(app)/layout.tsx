import { AppShell } from "@/components/shell/app-shell";
import { getNavBadges } from "@/lib/nav-badges";
import { getCurrentUser } from "@/lib/session";

// Signed in pages live in this route group (the folder name is not part of the URL).
export default function AppLayout({ children }: LayoutProps<"/">) {
  // Not awaited: the nav resolves it inside its own Suspense boundary, so pages are not held up.
  return (
    <AppShell badges={getNavBadges()} user={getCurrentUser()}>
      {children}
    </AppShell>
  );
}
