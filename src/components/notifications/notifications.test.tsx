// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import {
  notificationHref,
  notificationSentence,
  relativeTime,
  type NotificationItem,
} from "@/lib/notification-text";

const markRead = vi.fn(async (id: string) => ({ status: "ok" as const, marked: id ? 1 : 0 }));
const markAll = vi.fn(async () => ({ status: "ok" as const, marked: 2 }));
const loadMore = vi.fn();
vi.mock("@/app/actions/notifications", () => ({
  markReadAction: (id: string) => markRead(id),
  markAllReadAction: () => markAll(),
  loadNotificationsAction: (cursor: string) => loadMore(cursor),
}));
// happy-dom never loads images, so the real Photo would swap to its placeholder at once.
vi.mock("@/components/ui/photo", () => ({
  Photo: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element -- a test stand in
    <img src={src} alt={alt} />
  ),
}));
const respond = vi.fn();
vi.mock("@/app/actions/circle", () => ({ respondRequestAction: (...args: unknown[]) => respond(...args) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

// Spec 0011 AC-3 to AC-7, AC-11, AC-12

const now = Date.now();
const ago = (ms: number) => new Date(now - ms).toISOString();

function item(extra: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: "n1",
    type: "liked_moment",
    actorId: "u1",
    actorName: "Sam",
    momentId: "m1",
    momentTitle: "Beach day",
    read: false,
    createdAt: ago(2 * 3_600_000),
    ...extra,
  };
}

describe("sentences and targets (AC-4, AC-5)", () => {
  it("words every type and points it at the right place", () => {
    const cases: [NotificationItem["type"], string, string][] = [
      ["friend_request", "Sam sent you a friend request", "/circle#requests"],
      ["friend_accepted", "Sam accepted your friend request", "/circle"],
      ["tagged_companion", "Sam tagged you in Beach day", "/moments/m1"],
      ["mentioned_echo", "Sam mentioned you in an Echo on Beach day", "/moments/m1#echoes"],
      ["new_echo", "Sam added an Echo to Beach day", "/moments/m1#echoes"],
      ["liked_moment", "Sam liked Beach day", "/moments/m1"],
    ];
    for (const [type, sentence, href] of cases) {
      expect(notificationSentence(item({ type }))).toBe(sentence);
      expect(notificationHref(item({ type }))).toBe(href);
    }
  });

  it("names an untitled Moment by its date, and a hidden one as a Moment (spec 0014 AC-4)", () => {
    expect(notificationSentence(item({ momentTitle: "", momentDate: "1998-06-15" }))).toBe("Sam liked the Moment from 15 June 1998");
    expect(notificationSentence(item({ momentTitle: "", momentDate: "1998" }))).toBe("Sam liked the Moment from 1998");
    expect(notificationSentence(item({ momentTitle: undefined, momentDate: "1998" }))).toBe("Sam liked a Moment");
  });

  it("says a Moment with no link when the title is not readable", () => {
    const hidden = item({ momentId: undefined, momentTitle: undefined });
    expect(notificationSentence(hidden)).toBe("Sam liked a Moment");
    expect(notificationHref(hidden)).toBeNull();
    // A friend row never needs a Moment.
    expect(notificationHref(item({ type: "friend_request", momentId: undefined }))).toBe("/circle#requests");
  });
});

describe("relative time (AC-3)", () => {
  it("reads just now, minutes, hours, days, then a date", () => {
    expect(relativeTime(ago(10_000), now)).toBe("just now");
    expect(relativeTime(new Date(now + 5000).toISOString(), now)).toBe("just now");
    expect(relativeTime(ago(5 * 60_000), now)).toBe("5 min ago");
    expect(relativeTime(ago(2 * 3_600_000), now)).toBe("2 h ago");
    expect(relativeTime(ago(25 * 3_600_000), now)).toBe("1 day ago");
    expect(relativeTime(ago(3 * 86_400_000), now)).toBe("3 days ago");
    const older = relativeTime(ago(30 * 86_400_000), now, "en-GB");
    expect(older).not.toMatch(/ago/);
    expect(relativeTime(ago(800 * 86_400_000), now, "en-GB")).toMatch(/\d{4}/);
  });
});

describe("NotificationList", () => {
  beforeEach(() => {
    markRead.mockClear();
    markAll.mockClear();
    loadMore.mockReset();
    respond.mockReset();
  });
  afterEach(cleanup);

  // `toasts` is for rows with Accept and Decline, which toast their result. The toast region has its own
  // alert and status, so the other tests leave it out to keep those roles unique.
  async function show(items: NotificationItem[], opts: { cursor?: string | null; unread?: number; toasts?: boolean } = {}) {
    const { NotificationList } = await import("./notification-list");
    const list = (
      <NotificationList initialItems={items} initialCursor={opts.cursor ?? null} initialUnread={opts.unread ?? items.filter((i) => !i.read).length} />
    );
    return render(opts.toasts ? <ToastProvider>{list}</ToastProvider> : list);
  }

  it("shows the Moment preview as a decorative picture that does not change the row's name", async () => {
    const { container } = await show([item({ thumbUrl: "https://files.test/t.jpg" })]);
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://files.test/t.jpg");
    expect(img?.getAttribute("alt")).toBe("");
    expect(screen.getByRole("link", { name: /^Unread: Sam liked Beach day\s*,\s*2 h ago$/ })).toBeTruthy();
  });

  it("shows no picture when the Moment has no preview", async () => {
    const { container } = await show([item()]);
    expect(container.querySelector("img")).toBeNull();
  });

  describe("friend requests on the row", () => {
    const request = (extra: Partial<NotificationItem> = {}) =>
      item({ type: "friend_request", momentId: undefined, momentTitle: undefined, requestPending: true, ...extra });

    it("offers Accept and Decline beside the link, not inside it", async () => {
      await show([request()], { toasts: true });
      const accept = screen.getByRole("button", { name: "Accept Sam" });
      expect(screen.getByRole("button", { name: "Decline Sam" })).toBeTruthy();
      expect(accept.closest("a")).toBeNull();
      expect(screen.getByRole("link", { name: /Sam sent you a friend request/ }).getAttribute("href")).toBe("/circle#requests");
    });

    it("sends the person id, then replaces the buttons with the answer and marks the row read", async () => {
      respond.mockResolvedValue({ ok: true, status: "accepted", message: "Request accepted." });
      await show([request()], { toasts: true });
      await act(async () => {
        fireEvent.submit(screen.getByRole("button", { name: "Accept Sam" }).closest("form")!);
      });
      const sent = respond.mock.calls[0][1] as FormData;
      expect(sent.get("personId")).toBe("u1");
      expect(await screen.findByText("You and Sam are now friends")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Accept Sam" })).toBeNull();
      expect(markRead).toHaveBeenCalledWith("n1");
    });

    it("says Request declined after Decline", async () => {
      respond.mockResolvedValue({ ok: true, status: "none", message: "Request declined." });
      await show([request()], { toasts: true });
      await act(async () => {
        fireEvent.submit(screen.getByRole("button", { name: "Decline Sam" }).closest("form")!);
      });
      expect(await screen.findByText("Request declined")).toBeTruthy();
    });

    it("says a request was already answered when the answer comes back stale", async () => {
      respond.mockResolvedValue({ message: "That has already changed. Refreshing.", stale: true });
      await show([request()], { toasts: true });
      await act(async () => {
        fireEvent.submit(screen.getByRole("button", { name: "Accept Sam" }).closest("form")!);
      });
      expect(await screen.findByText("This request was already answered")).toBeTruthy();
    });

    it("offers no buttons once the request is no longer waiting", async () => {
      await show([request({ requestPending: false })], { toasts: true });
      expect(screen.queryByRole("button", { name: /Accept|Decline/ })).toBeNull();
    });
  });

  it("shows the empty state", async () => {
    await show([]);
    expect(screen.getByText("Nothing yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark all read" })).toBeNull();
  });

  it("names an unread row with 'Unread:' first, and a read row without it", async () => {
    await show([item(), item({ id: "n2", read: true, actorName: "Kim" })]);
    expect(screen.getByRole("link", { name: /^Unread: Sam liked Beach day\s*,\s*2 h ago$/ }).getAttribute("href")).toBe("/moments/m1");
    expect(screen.getByRole("link", { name: /^Kim liked Beach day\s*,\s*2 h ago$/ })).toBeTruthy();
  });

  it("marks a row read when tapped, without waiting, and lowers the count", async () => {
    await show([item(), item({ id: "n2", actorName: "Kim" })]);
    expect(screen.getByText("2 unread")).toBeTruthy();
    // Stop the click from navigating in the test.
    const link = screen.getByRole("link", { name: /Sam liked/ });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(markRead).toHaveBeenCalledWith("n1");
    expect(screen.getByText("1 unread")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Sam liked Beach day/ })).toBeTruthy();
  });

  it("makes an unreadable Moment a button that only marks it read", async () => {
    await show([item({ momentId: undefined, momentTitle: undefined })]);
    const button = screen.getByRole("button", { name: /Sam liked a Moment/ });
    fireEvent.click(button);
    expect(markRead).toHaveBeenCalledWith("n1");
    expect(screen.queryByRole("link", { name: /Sam liked/ })).toBeNull();
  });

  it("marks all read from the server count, even with rows not loaded, and announces it", async () => {
    await show([item()], { unread: 7, cursor: "c1" });
    expect(screen.getByText("7 unread")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    });
    expect(markAll).toHaveBeenCalledTimes(1);
    expect(screen.getByText("All caught up")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark all read" })).toBeNull();
    expect(screen.getAllByRole("status").some((el) => el.textContent === "All notifications marked read")).toBe(true);
  });

  it("loads more rows, drops repeats, and keeps its rows on an error with Try again", async () => {
    await show([item()], { cursor: "c1" });
    loadMore.mockResolvedValueOnce({ status: "error", message: "We could not load your notifications. Please try again." });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("We could not load");
    expect(screen.getByRole("link", { name: /Sam liked/ })).toBeTruthy();

    loadMore.mockResolvedValueOnce({
      status: "ok",
      notifications: [item(), item({ id: "n3", actorName: "Lee" })],
      nextCursor: null,
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(loadMore).toHaveBeenLastCalledWith("c1");
  });
});
