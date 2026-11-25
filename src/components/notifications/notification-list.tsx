"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { respondRequestAction } from "@/app/actions/circle";
import {
  loadNotificationsAction,
  markAllReadAction,
  markReadAction,
} from "@/app/actions/notifications";
import { useCircleAction } from "@/components/circle/use-circle-action";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Photo } from "@/components/ui/photo";
import { cn } from "@/lib/cn";
import { MESSAGES } from "@/lib/messages";
import {
  notificationHref,
  notificationSentence,
  relativeTime,
  type NotificationItem,
} from "@/lib/notification-text";

/** The time text, worked out in the browser (its clock and locale). It does not tick while the page is open. */
function RelativeTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {relativeTime(iso)}
    </time>
  );
}

const ROW =
  "press flex min-h-11 w-full items-start gap-3 rounded-2xl px-1 py-3 text-left transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised focus-visible:bg-raised focus-visible:outline-offset-[-2px]";

function RowBody({ item }: { item: NotificationItem }) {
  const sentence = notificationSentence(item);
  const byName = sentence.startsWith(item.actorName);
  return (
    <>
      <Avatar
        id={item.actorId}
        displayName={item.actorName}
        size={48}
        labelled={false}
      />
      <span className="min-w-0 flex-1 text-sm leading-snug">
        {!item.read ? <span className="sr-only">Unread: </span> : null}
        {byName ? (
          <>
            <span className="font-semibold">{item.actorName}</span>
            {sentence.slice(item.actorName.length)}
          </>
        ) : (
          sentence
        )}
        <span className="sr-only">, </span>
        <span aria-hidden="true" className="text-muted">
          {" "}
          ·{" "}
        </span>
        <span className="text-muted">
          <RelativeTime iso={item.createdAt} />
        </span>
      </span>
      <span
        aria-hidden="true"
        data-unread-dot={!item.read || undefined}
        className={cn(
          "mt-1 size-2.5 shrink-0 rounded-full",
          item.read ? "bg-transparent" : "bg-accent",
        )}
      />
      {item.thumbUrl && item.momentId ? (
        // The sentence already names the Moment, so the picture is decoration (empty alt).
        <span className="size-14 shrink-0 overflow-hidden rounded-2xl">
          <Photo src={item.thumbUrl} alt="" fit="fill" seed={item.momentId} />
        </span>
      ) : null}
    </>
  );
}

type Answer = "accepted" | "declined" | "gone";

/**
 * Accept and Decline right on a friend request row. It sits next to the row's link, not inside it, so no
 * button is nested in a link. The Circle actions do the work, and the answer replaces the buttons.
 */
function RequestActions({
  item,
  onAnswered,
}: {
  item: NotificationItem;
  onAnswered: () => void;
}) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [, action, pending] = useCircleAction(respondRequestAction, {
    onResult: (result) => {
      if (result.stale) setAnswer("gone");
      else if (result.ok)
        setAnswer(result.status === "accepted" ? "accepted" : "declined");
      else return;
      onAnswered();
    },
  });

  return (
    <div className="pb-3 pl-[4.25rem] pr-1">
      {answer ? (
        <p role="status" className="text-sm text-muted">
          {answer === "accepted"
            ? `You and ${item.actorName} are now friends`
            : answer === "declined"
              ? "Request declined"
              : "This request was already answered"}
        </p>
      ) : (
        <form action={action} className="flex gap-2">
          <input type="hidden" name="personId" value={item.actorId} />
          <Button
            type="submit"
            name="accept"
            value="true"
            busy={pending}
            aria-label={`Accept ${item.actorName}`}
            className="min-h-9 rounded-full px-5 text-sm"
          >
            Accept
          </Button>
          <Button
            type="submit"
            name="accept"
            value="false"
            variant="ghost"
            disabled={pending}
            aria-label={`Decline ${item.actorName}`}
            className="min-h-9 rounded-full bg-raised px-5 text-sm text-muted"
          >
            Decline
          </Button>
        </form>
      )}
    </div>
  );
}

/**
 * The inbox (spec 0011). The first page comes from the server. After that this list is the truth: a tap marks
 * its own row read, Mark all read marks every row held, and a refresh from the server never resets it.
 * `unread` is the server's count, lowered here, so the button never depends on which rows are loaded (AC-7).
 */
export function NotificationList({
  initialItems,
  initialCursor,
  initialUnread,
}: {
  initialItems: NotificationItem[];
  initialCursor: string | null;
  initialUnread: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [unread, setUnread] = useState(initialUnread);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState<"more" | "all">("more");
  const [loading, setLoading] = useState(false);
  const [marking, setMarking] = useState(false);
  const [announce, setAnnounce] = useState("");
  const busy = useRef(false);
  const ids = useRef(new Set(initialItems.map((i) => i.id)));

  /** AC-6: mark one row read here at once, and ask the server without holding up the navigation. */
  const onRead = (item: NotificationItem) => {
    if (item.read) return;
    setItems((current) =>
      current.map((i) => (i.id === item.id ? { ...i, read: true } : i)),
    );
    setUnread((n) => Math.max(0, n - 1));
    void markReadAction(item.id).catch(() => undefined); // a failure leaves the row unread on the next visit
  };

  const loadMore = async () => {
    if (!cursor || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    setRetry("more");
    try {
      const result = await loadNotificationsAction(cursor);
      if (result.status === "signed_out") {
        router.replace("/sign-in");
        return;
      }
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      const fresh = result.notifications.filter((n) => !ids.current.has(n.id));
      fresh.forEach((n) => ids.current.add(n.id));
      setItems((current) => [...current, ...fresh]);
      setCursor(result.nextCursor);
    } catch {
      setError(MESSAGES.notificationsFailed);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const markAll = async () => {
    setMarking(true);
    setError(null);
    setRetry("all");
    try {
      const result = await markAllReadAction();
      if (result.status === "signed_out") {
        router.replace("/sign-in");
        return;
      }
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setItems((current) =>
        current.map((i) => (i.read ? i : { ...i, read: true })),
      );
      setUnread(0);
      setAnnounce(MESSAGES.allMarkedRead);
    } catch {
      setError(MESSAGES.markAllFailed);
    } finally {
      setMarking(false);
    }
  };

  if (items.length === 0) {
    return (
      <EmptyState title={MESSAGES.notificationsEmptyTitle}>
        {MESSAGES.notificationsEmpty}
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {unread > 0 ? `${unread} unread` : "All caught up"}
        </p>
        {unread > 0 ? (
          <Button
            variant="secondary"
            busy={marking}
            onClick={() => void markAll()}
          >
            Mark all read
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>

      <ul className="glass-panel flex flex-col divide-y divide-border">
        {items.map((item) => {
          const href = notificationHref(item);
          return (
            <li key={item.id}>
              {href ? (
                <Link href={href} onClick={() => onRead(item)} className={ROW}>
                  <RowBody item={item} />
                </Link>
              ) : (
                // AC-5: the Moment cannot be read any more, so there is nowhere to go. The row only marks itself read.
                <button
                  type="button"
                  onClick={() => onRead(item)}
                  className={ROW}
                >
                  <RowBody item={item} />
                </button>
              )}
              {item.type === "friend_request" && item.requestPending ? (
                <RequestActions item={item} onAnswered={() => onRead(item)} />
              ) : null}
            </li>
          );
        })}
      </ul>

      {error ? (
        <Banner
          tone="danger"
          action={
            <Button
              variant="secondary"
              onClick={() => void (retry === "all" ? markAll() : loadMore())}
            >
              Try again
            </Button>
          }
        >
          {error}
        </Banner>
      ) : null}

      {cursor ? (
        <Button
          variant="secondary"
          busy={loading}
          onClick={() => void loadMore()}
          className="self-center"
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}
