import type { CurrentUser } from "@/lib/session";
import { ProfileLink } from "./nav-links";

/** Waits for the signed in person inside its own Suspense boundary, so pages are not held up. Signed out: no picture. */
export async function ProfileSlot({ user }: { user: Promise<CurrentUser | null> }) {
  const current = await user;
  if (!current) return null;
  return <ProfileLink user={{ id: current.id, displayName: current.displayName }} />;
}
