import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Echo } from "@/models/echo";
import { Friendship } from "@/models/friendship";
import { Keepsake } from "@/models/keepsake";
import { Moment } from "@/models/moment";
import { Notification, type NotificationType } from "@/models/notification";
import { User } from "@/models/user";
import { decodeCursor, encodeCursor } from "./cursor";
import { DataError } from "./errors";
import { personFrom, type PersonView } from "./friends";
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
  /** The Moment's event date, to name an untitled Moment (spec 0014 AC-4). */
  momentDate?: string;
  /** The Moment's first photo thumbnail key, set only when the viewer can read the Moment (spec 0016 preview). */
  thumbKey?: string;
  echoId?: string;
  friendshipId?: string;
  /** Friend request rows only: true while that request still waits on the viewer to answer. */
  requestPending?: boolean;
  read: boolean;
  createdAt: Date;
};

export type InboxPage = {
  notifications: NotificationView[];
  nextCursor: string | null;
};

/** AC-12, AC-16: the viewer's inbox, newest first, 20 per page, stable cursor. */
export async function listNotifications(
  viewerId: string,
  cursor?: string | null,
): Promise<InboxPage> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const after = cursor ? decodeCursor(cursor) : null;

  await connectDb();
  const filter = after
    ? {
        recipientId: viewer,
        $or: [
          { createdAt: { $lt: after.createdAt } },
          { createdAt: after.createdAt, _id: { $lt: after.id } },
        ],
      }
    : { recipientId: viewer };

  const rows = await Notification.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(LIMITS.inboxPageSize + 1)
    .lean();
  const page = rows.slice(0, LIMITS.inboxPageSize);
  const last = page[page.length - 1];

  const momentIds = [
    ...new Map(
      page.flatMap((r) =>
        r.momentId ? [[r.momentId.toString(), r.momentId] as const] : [],
      ),
    ).values(),
  ];
  const requestIds = page.flatMap((r) =>
    r.type === "friend_request" && r.friendshipId ? [r.friendshipId] : [],
  );
  const [actors, titles, waiting] = await Promise.all([
    // deleted:ok names only: the notifications a deleted account caused are erased, any left show Former member (spec 0021).
    User.find(
      {
        _id: {
          $in: [...new Set(page.map((r) => r.actorId.toString()))].map(
            (id) => new Types.ObjectId(id),
          ),
        },
      },
      { displayName: 1, deletedAt: 1 },
    ).lean(),
    readableTitles(viewer, momentIds),
    requestIds.length === 0
      ? []
      : // deleted:ok the request rows of a deleted account are archived and removed (spec 0021).
        Friendship.find(
          {
            _id: { $in: requestIds },
            status: "pending",
            userIds: viewer,
            requesterId: { $ne: viewer },
          },
          { _id: 1 },
        ).lean(),
  ]);
  const actorById = new Map(actors.map((a) => [a._id.toString(), a]));
  const waitingIds = new Set(waiting.map((f) => f._id.toString()));
  const thumbs = await firstThumbs(
    [...titles.keys()].map((id) => new Types.ObjectId(id)),
  );

  return {
    notifications: page.map((r) => {
      const momentId = r.momentId?.toString();
      const found = momentId ? titles.get(momentId) : undefined;
      const title = found?.title;
      return {
        id: r._id.toString(),
        type: r.type,
        actor: personFrom(
          r.actorId.toString(),
          actorById.get(r.actorId.toString()),
        ),
        // A Moment the viewer can no longer read is not named, and not linked.
        momentId: found === undefined ? undefined : momentId,
        momentTitle: title,
        momentDate: found?.eventDate,
        thumbKey: found && momentId ? thumbs.get(momentId) : undefined,
        echoId: r.echoId?.toString(),
        friendshipId: r.friendshipId?.toString(),
        requestPending:
          r.type === "friend_request"
            ? r.friendshipId
              ? waitingIds.has(r.friendshipId.toString())
              : false
            : undefined,
        read: r.readAt != null,
        createdAt: r.createdAt,
      };
    }),
    nextCursor:
      rows.length > LIMITS.inboxPageSize && last
        ? encodeCursor(last.createdAt, last._id)
        : null,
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
export async function markRead(
  viewerId: string,
  ids: string[],
): Promise<number> {
  const viewer = parseObjectId(viewerId);
  if (!viewer || !Array.isArray(ids)) throw new DataError("NOT_FOUND");
  const parsed = ids
    .slice(0, LIMITS.markReadMax)
    .flatMap((id) => parseObjectId(id) ?? []);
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
  const result = await Notification.updateMany(
    { recipientId: viewer, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return result.modifiedCount;
}

/** The thumbnail key of each Moment's first own photo (an Echo's photos do not count). Moments without photos are left out. */
async function firstThumbs(
  momentIds: Types.ObjectId[],
): Promise<Map<string, string>> {
  const thumbs = new Map<string, string>();
  if (momentIds.length === 0) return thumbs;
  const rows = await Keepsake.find(
    { momentId: { $in: momentIds }, echoId: null },
    { momentId: 1, thumbKey: 1 },
  )
    .sort({ _id: 1 })
    .lean();
  for (const k of rows)
    if (!thumbs.has(k.momentId.toString()))
      thumbs.set(k.momentId.toString(), k.thumbKey);
  return thumbs;
}

/**
 * The titles of those Moments the viewer can read right now: a Companion, or mentioned in one
 * of its Echoes (the same rule as `findReadableMoment`, run for many Moments in few queries).
 */
async function readableTitles(
  viewer: Types.ObjectId,
  momentIds: Types.ObjectId[],
): Promise<Map<string, { title: string; eventDate: string }>> {
  if (momentIds.length === 0) return new Map();

  const asCompanion = await Moment.find(
    { _id: { $in: momentIds }, companionIds: viewer },
    { title: 1, eventDate: 1 },
  ).lean();
  const titles = new Map(
    asCompanion.map((m) => [
      m._id.toString(),
      { title: m.title, eventDate: m.eventDate },
    ]),
  );

  const rest = momentIds.filter((id) => !titles.has(id.toString()));
  if (rest.length > 0) {
    const mentions = await Echo.find(
      { momentId: { $in: rest }, mentionIds: viewer },
      { momentId: 1 },
    ).lean();
    const mentionedIds = [
      ...new Map(
        mentions.map((e) => [e.momentId.toString(), e.momentId]),
      ).values(),
    ];
    const moments = await Moment.find(
      { _id: { $in: mentionedIds } },
      { title: 1, eventDate: 1 },
    ).lean();
    for (const m of moments)
      titles.set(m._id.toString(), { title: m.title, eventDate: m.eventDate });
  }
  return titles;
}
