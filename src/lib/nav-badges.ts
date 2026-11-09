import "server-only";
import { countIncomingRequests } from "@/lib/data/friends";
import { countUnread } from "@/lib/data/notifications";
import { getCurrentUser } from "@/lib/session";
import type { NavBadges } from "@/components/shell/nav";

/**
 * Counts for the nav: the request count on Circle (spec 0005 AC-4) and the unread count on the
 * Notifications bell (spec 0011 AC-2). It never redirects, so a signed out page just shows no badge;
 * the pages themselves call `verifySession`.
 */
export async function getNavBadges(): Promise<NavBadges> {
  const user = await getCurrentUser();
  if (!user) return {};
  const [requests, unread] = await Promise.all([countIncomingRequests(user.id), countUnread(user.id)]);
  return { "/circle": requests, "/notifications": unread };
}
