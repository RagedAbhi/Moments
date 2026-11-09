import "server-only";
import { connectDb } from "@/lib/db";
import { Moment } from "@/models/moment";
import { isAuthorOrFriendOfAuthor } from "./echoes";
import { DataError } from "./errors";
import { parseObjectId } from "./ids";
import { findReadableMoment, hydrate, type PersonView } from "./moments";
import { notifyLike } from "./notify";
import { THROTTLE } from "./rules";
import { consumeRate, likeKey } from "./throttle";

/**
 * Spec 0010 AC-5, AC-6, AC-10, AC-19. Sets the wanted state of the viewer's like, never toggles, so a repeat
 * or a retry cannot count twice. Adding needs a Companion who is the author or a friend of the author;
 * removing needs only being a Companion. The rate allowance is spent only after the access checks pass.
 */
export async function setLike(
  viewerId: string,
  momentId: string,
  liked: boolean,
): Promise<{ liked: boolean; likedBy: PersonView[] }> {
  const viewer = parseObjectId(viewerId);
  const id = parseObjectId(momentId);
  if (!viewer || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const moment = await findReadableMoment(viewer, id);
  if (!moment) throw new DataError("NOT_FOUND");
  if (!moment.companionIds.some((c) => c.equals(viewer)))
    throw new DataError("NOT_COMPANION");
  if (liked && !(await isAuthorOrFriendOfAuthor(viewer, moment)))
    throw new DataError("CANNOT_LIKE");

  await consumeRate(likeKey(viewerId), THROTTLE.likesMax);

  const updated = await Moment.findOneAndUpdate(
    { _id: id, companionIds: viewer },
    liked ? { $addToSet: { likedByIds: viewer } } : { $pull: { likedByIds: viewer } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new DataError("NOT_FOUND");
  // Spec 0011 AC-8: once per liker per Moment, so a repeat like adds nothing.
  if (liked) await notifyLike(moment.authorId, viewer, id);

  const [view] = await hydrate([updated]);
  return { liked: view.likedBy.some((p) => p.id === viewerId), likedBy: view.likedBy };
}
