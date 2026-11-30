import type { NotificationView } from "@/lib/data/notifications";
import { formatEventDate } from "@/lib/event-date";

// What a notification says and where it goes (spec 0011 AC-3, AC-4, AC-5). Plain data in, plain text out,
// so the server and the browser can both use it. Dates travel as ISO text.

export type NotificationItem = {
  id: string;
  type: NotificationView["type"];
  actorId: string;
  actorName: string;
  /** Set only when the viewer can still read that Moment (AC-5). */
  momentId?: string;
  momentTitle?: string;
  momentDate?: string;
  /** A signed thumbnail link for the Moment's first photo, when it has one and could be signed. */
  thumbUrl?: string;
  /** Friend request rows: true while the request still waits on the viewer, so the row can offer Accept and Decline. */
  requestPending?: boolean;
  read: boolean;
  createdAt: string;
};

export function toNotificationItem(view: NotificationView, thumbUrl?: string | null): NotificationItem {
  return {
    id: view.id,
    type: view.type,
    actorId: view.actor.id,
    actorName: view.actor.displayName,
    momentId: view.momentId,
    momentTitle: view.momentTitle,
    momentDate: view.momentDate,
    thumbUrl: thumbUrl ?? undefined,
    requestPending: view.requestPending,
    read: view.read,
    createdAt: view.createdAt.toISOString(),
  };
}

/** AC-4: the sentence. Without a readable title it says "a Moment" (AC-5). */
export function notificationSentence(item: NotificationItem): string {
  const name = item.actorName;
  // Readable and untitled is an empty string (spec 0014 AC-4); not readable is undefined (spec 0011 AC-5).
  const title =
    item.momentTitle === undefined
      ? "a Moment"
      : item.momentTitle.trim() !== ""
        ? item.momentTitle
        : item.momentDate
          ? `the Moment from ${formatEventDate(item.momentDate)}`
          : "a Moment";
  switch (item.type) {
    case "friend_request":
      return `${name} sent you a friend request`;
    case "friend_accepted":
      return `${name} accepted your friend request`;
    case "tagged_companion":
      return `${name} tagged you in ${title}`;
    case "mentioned_echo":
      return `${name} mentioned you in an Echo on ${title}`;
    case "new_echo":
      return `${name} added an Echo to ${title}`;
    case "liked_moment":
      return `${name} liked ${title}`;
    case "liked_echo":
      return `${name} liked your Echo on ${title}`;
    case "invite_accepted":
      return `${name} joined from your invite`;
  }
}

/** AC-4, AC-5: where the row goes, or null when the Moment cannot be read (the row is then a button). */
export function notificationHref(item: NotificationItem): string | null {
  switch (item.type) {
    case "friend_request":
      return "/circle#requests";
    case "friend_accepted":
    case "invite_accepted":
      return "/circle";
    case "tagged_companion":
    case "liked_moment":
      return item.momentId ? `/moments/${item.momentId}` : null;
    case "mentioned_echo":
    case "new_echo":
    case "liked_echo":
      return item.momentId ? `/moments/${item.momentId}#echoes` : null;
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** AC-3: "just now", "5 min ago", "2 h ago", "3 days ago", then a short date. */
export function relativeTime(iso: string, now: number = Date.now(), locale?: string): string {
  const then = new Date(iso);
  const age = now - then.getTime();
  if (age < MINUTE) return "just now"; // also a time slightly in the future (clock skew)
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h ago`;
  if (age < 7 * DAY) {
    const days = Math.floor(age / DAY);
    return days === 1 ? "1 day ago" : `${days} days ago`;
  }
  const sameYear = then.getFullYear() === new Date(now).getFullYear();
  return then.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
