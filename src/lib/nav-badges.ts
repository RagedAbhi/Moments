import "server-only";
import { countIncomingRequests } from "@/lib/data/friends";
import { getCurrentUser } from "@/lib/session";
import type { NavBadges } from "@/components/shell/nav";

/**
 * Counts for the nav (spec 0005 AC-4): the request count on Circle. It never redirects, so a
 * signed out page just shows no badge; the pages themselves call `verifySession`.
 */
export async function getNavBadges(): Promise<NavBadges> {
  const user = await getCurrentUser();
  if (!user) return {};
  return { "/circle": await countIncomingRequests(user.id) };
}
