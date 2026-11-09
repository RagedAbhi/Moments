"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  loadNotificationsAction,
  markAllReadAction,
  markReadAction,
} from "@/app/actions/notifications";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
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
  "press flex min-h-11 w-full items-start gap-3 px-1 py-3 text-left transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-border focus-visible:bg-border";

function RowBody({ item }: { item: NotificationItem }) {
  return (
    <>
      <span
        aria-hidden="true"
        data-unread-dot={!item.read || undefined}
        className={cn(
          "mt-2 size-2.5 shrink-0 rounded-full",
          item.read ? "bg-transparent" : "bg-accent",
        )}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn(!item.read && "font-semibold")}>
          {!item.read ? <span className="sr-only">Unread: </span> : null}
          {notificationSentence(item)}
          <span className="sr-only">, </span>
        </span>
        <span className="text-sm text-muted">
          <RelativeTime iso={item.createdAt} />
        </span>
      </span>
    </>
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
    setItems((current) => current.map((i) => (i.id === item.id ? { ...i, read: true } : i)));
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
      setItems((current) => current.map((i) => (i.read ? i : { ...i, read: true })));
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
      <EmptyState title={MESSAGES.notificationsEmptyTitle}>{MESSAGES.notificationsEmpty}</EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="text-sm text-muted">{unread > 0 ? `${unread} unread` : "All caught up"}</p>
        {unread > 0 ? (
          <Button variant="quiet" busy={marking} onClick={() => void markAll()}>
            Mark all read
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>

      <ul className="divide-y divide-border rounded-lg border border-border bg-card px-3">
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
                <button type="button" onClick={() => onRead(item)} className={ROW}>
                  <RowBody item={item} />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {error ? (
        <Banner
          tone="danger"
          action={
            <Button variant="quiet" onClick={() => void (retry === "all" ? markAll() : loadMore())}>
              Try again
            </Button>
          }
        >
          {error}
        </Banner>
      ) : null}

      {cursor ? (
        <Button variant="quiet" busy={loading} onClick={() => void loadMore()} className="self-center">
          Load more
        </Button>
      ) : null}
    </div>
  );
}
