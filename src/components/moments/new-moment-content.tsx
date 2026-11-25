import "server-only";
import { NewMoment } from "@/components/moments/new-moment";
import { listFriends } from "@/lib/data/friends";
import { reserveMomentId } from "@/lib/data/moments";
import { repairPendingTags } from "@/lib/data/tags";
import { makeReservation } from "@/lib/reservation";
import { verifySession } from "@/lib/session";

/**
 * Reads what the composer needs: a reserved id for the photos, its signed token, and your Circle to tag. Used by the
 * `/new` page and by the New Moment sheet (`@modal/(.)new`).
 */
export async function NewMomentContent() {
  const viewer = await verifySession();
  // Settle any pending tag a failed update left behind (spec 0006).
  await repairPendingTags(viewer.id);
  // Reloading makes a new id; photos uploaded under the old one are accepted orphans (spec 0001).
  const id = reserveMomentId();
  const token = makeReservation(viewer.id, id);
  const friends = (await listFriends(viewer.id)).map(
    ({ id, displayName, username }) => ({ id, displayName, username }),
  );

  return (
    <NewMoment
      momentId={id}
      token={token}
      me={{ id: viewer.id, displayName: viewer.displayName }}
      friends={friends}
    />
  );
}
