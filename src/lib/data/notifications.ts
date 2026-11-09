import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Echo } from "@/models/echo";
import { Moment } from "@/models/moment";
import { Notification, type NotificationType } from "@/models/notification";
import { User } from "@/models/user";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import type { PersonView } from "./friends";
import { parseObjectId } from "./ids";
import { LIMITS } from "./rules";

// Writing notifications is `notify.ts`, called from the friend, Moment and Echo functions.
// This file is the inbox: reading, counting and marking read.

export type NotificationView = {
  id: string;
  type: NotificationType;
  actor: PersonView;
  /** Set only when the viewer can still read that Moment (AC-12). */
  momentId?: string;
  momentTitle?: string;
  echoId?: string;
  friendshipId?: string;
  read: boolean;
  createdAt: Date;
};

export type InboxPage = { notifications: NotificationView[]; nextCursor: string | null };

/** AC-12, AC-16: the viewer's inbox, newest first, 20 per page, stable cursor. */
export async function listNotifications(viewerId: string, cursor?: string | null): Promise<InboxPage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  const filter = after
    ? {
        recipientId: viewer,
        $or: [{ createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $lt: after.id } }],
      }
    : { recipientId: viewer };

  const rows = await Notification.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(LIMITS.inboxPageSize + 1)
    .lean();
  const page = rows.slice(0, LIMITS.inboxPageSize);
  const last = page[page.length - 1];

  const momentIds = [...new Map(page.flatMap((r) => (r.momentId ? [[r.momentId.toString(), r.momentId] as const] : []))).values()];
  const [actors, titles] = await Promise.all([
    User.find({ _id: { $in: [...new Set(page.map((r) => r.actorId.toString()))].map((id) => new Types.ObjectId(id)) } }, { displayName: 1 }).lean(),
    readableTitles(viewer, momentIds),
  ]);
  const names = new Map(actors.map((a) => [a._id.toString(), a.displayName]));

  return {
    notifications: page.map((r) => {
      const momentId = r.momentId?.toString();
      const title = momentId ? titles.get(momentId) : undefined;
      return {
        id: r._id.toString(),
        type: r.type,
        actor: { id: r.actorId.toString(), displayName: names.get(r.actorId.toString()) ?? "Someone" },
        // A Moment the viewer can no longer read is not named, and not linked.
        momentId: title === undefined ? undefined : momentId,
        momentTitle: title,
        echoId: r.echoId?.toString(),
        friendshipId: r.friendshipId?.toString(),
        read: r.readAt != null,
        createdAt: r.createdAt,
      };
    }),
    nextCursor: rows.length > LIMITS.inboxPageSize && last ? encodeCursor(last.createdAt, last._id) : null,
  };
}

/** The unread count: this person's rows with no `readAt`. */
export async function countUnread(viewerId: string): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  await connectDb();
  return Notification.countDocuments({ recipientId: viewer, readAt: null });
}

/** AC-12: mark some of the viewer's own notifications read. Ids that are not theirs are ignored. */
export async function markRead(viewerId: string, ids: string[]): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer || !Array.isArray(ids)) throw new DataError("NOT_FOUND");
  const parsed = ids.slice(0, LIMITS.markReadMax).flatMap((id) => parseObjectId(id) ?? []);
  if (parsed.length === 0) return 0;

  await connectDb();
  const result = await Notification.updateMany(
    { _id: { $in: parsed }, recipientId: viewer, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return result.modifiedCount;
}

/** Spec 0011 AC-7: mark every unread notification of the viewer read, loaded or not. */
export async function markAllRead(viewerId: string): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  await connectDb();
  const result = await Notification.updateMany({ recipientId: viewer, readAt: null }, { $set: { readAt: new Date() } });
  return result.modifiedCount;
}

/**
 * The titles of those Moments the viewer can read right now: a Companion, or mentioned in one
 * of its Echoes (the same rule as `findReadableMoment`, run for many Moments in few queries).
 */
async function readableTitles(viewer: Types.ObjectId, momentIds: Types.ObjectId[]): Promise<Map<string, string>> {
  if (momentIds.length === 0) return new Map();

  const asCompanion = await Moment.find({ _id: { $in: momentIds }, companionIds: viewer }, { title: 1 }).lean();
  const titles = new Map(asCompanion.map((m) => [m._id.toString(), m.title]));

  const rest = momentIds.filter((id) => !titles.has(id.toString()));
  if (rest.length > 0) {
    const mentions = await Echo.find({ momentId: { $in: rest }, mentionIds: viewer }, { momentId: 1 }).lean();
    const mentionedIds = [...new Map(mentions.map((e) => [e.momentId.toString(), e.momentId])).values()];
    const moments = await Moment.find({ _id: { $in: mentionedIds } }, { title: 1 }).lean();
    for (const m of moments) titles.set(m._id.toString(), m.title);
  }
  return titles;
}
