// @vitest-environment happy-dom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { stubImageComplete } from "@/test/image-stub";
import type { EchoThreadResult } from "@/app/actions/echoes";
import type { HearthMoreResult } from "@/app/actions/hearth";
import type { SetLikeResult } from "@/app/actions/likes";
import { ToastProvider } from "@/components/ui/toast";
import type { FeedPost } from "@/lib/hearth";
import { FeedList } from "./feed-list";
import { frameRatio } from "./post-carousel";
import { Post } from "./post";

// Spec 0010 AC-2 to AC-4, AC-6 to AC-9, AC-11, AC-17, AC-18, and spec 0013 AC-2 to AC-10.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const like =
  vi.fn<(momentId: string, liked: boolean) => Promise<SetLikeResult>>();
vi.mock("@/app/actions/likes", () => ({
  setLikeAction: (m: string, l: boolean) => like(m, l),
}));
const thread = vi.fn<(momentId: string) => Promise<EchoThreadResult>>();
vi.mock("@/app/actions/echoes", () => ({
  addEchoAction: vi.fn(),
  prepareEchoAction: vi.fn(async () => ({
    status: "ok",
    echoId: "e1",
    people: [],
  })),
  loadEchoThreadAction: (m: string) => thread(m),
}));
vi.mock("@/app/actions/moments", () => ({ deleteMomentAction: vi.fn() }));
vi.mock("@/app/actions/hearth", () => ({ loadMoreHearthAction: vi.fn() }));

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as Record<
    string,
    unknown
  >;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  Element.prototype.scrollTo =
    function () {} as typeof Element.prototype.scrollTo;
});

let restoreImages: () => void;
beforeEach(() => {
  like.mockReset();
  thread.mockReset();
  thread.mockResolvedValue({ status: "ok", echoes: [], canLike: true, viewer: { id: "me", displayName: "Me" } });
  // happy-dom never loads images, so they would all read as already failed.
  restoreImages = stubImageComplete(false);
});
afterEach(() => {
  restoreImages();
  vi.unstubAllGlobals();
});

const me = { id: "u2", displayName: "Ben Bell" };
const ana = { id: "u1", displayName: "Ana Ames" };

const photo = (n: number, w = 100, h = 100) => ({
  id: `k${n}`,
  key: `moments/m1/${n}.jpg`,
  url: `https://s/${n}.jpg`,
  width: w,
  height: h,
});

function make(over: Partial<FeedPost> = {}): FeedPost {
  return {
    id: "m1",
    title: "Beach day",
    eventDate: "2019-07-14",
    place: "Goa",
    story: "A long warm day",
    href: "/moments/m1",
    sharedAt: "2026-11-13T10:00:00.000Z",
    author: ana,
    companions: [],
    photos: [photo(1), photo(2), photo(3)],
    likedBy: [],
    viewerLiked: false,
    relation: "friend",
    echoCount: 0,
    echoFull: false,
    latestEchoes: [],
    ...over,
  };
}

const show = (
  post: FeedPost,
  props: Partial<React.ComponentProps<typeof Post>> = {},
) =>
  render(
    <ToastProvider>
      <Post post={post} viewer={me} {...props} />
    </ToastProvider>,
  );

const heart = () => screen.getByRole("button", { name: /^(Like|Unlike)$/ });

describe("the post (AC-3, AC-9, AC-11)", () => {
  it("shows the header, caption, counts, and the viewer's display name on their own Moment", () => {
    show(make({ author: me, likedBy: [ana], echoCount: 1 }));
    expect(screen.getByText("Ben Bell")).toBeTruthy();
    expect(screen.getAllByText(/Goa/).length).toBeGreaterThan(0);
    expect(
      screen.getByText("Beach day").closest("a")?.getAttribute("href"),
    ).toBe("/moments/m1");
    expect(screen.getByText("1 like")).toBeTruthy();
    expect(screen.getByText("1 Echo")).toBeTruthy();
  });

  it("shows 0 likes and 5 Echoes as plain numbers with the full words for screen readers", () => {
    show(make({ echoCount: 5 }));
    expect(screen.getByText("0 likes")).toBeTruthy();
    expect(screen.getByText("5 Echoes")).toBeTruthy();
  });

  it("cuts a long story and links to the Moment with more", () => {
    show(make({ story: "x".repeat(400) }));
    expect(
      screen.getByRole("link", { name: "more" }).getAttribute("href"),
    ).toBe("/moments/m1");
  });

  it("shows no heart and no field to a mentioned reader, and a line to a former friend", () => {
    const { unmount } = show(make({ relation: "reader" }));
    expect(screen.queryByRole("button", { name: /Like|Unlike/ })).toBeNull();
    expect(screen.queryByRole("form", { name: "Add an Echo" })).toBeNull();
    unmount();
    show(make({ relation: "former_friend" }));
    expect(screen.queryByRole("button", { name: /Like/ })).toBeNull();
    expect(
      screen.getByText(
        /you can only add Echoes and likes while you are friends with Ana Ames/,
      ),
    ).toBeTruthy();
  });

  it("lets a former friend take back an old like", async () => {
    like.mockResolvedValue({ status: "ok", liked: false, likedBy: [] });
    show(make({ relation: "former_friend", likedBy: [me], viewerLiked: true }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Unlike" }));
    });
    expect(like).toHaveBeenCalledWith("m1", false);
  });

  it("shows the full line when the Moment cannot take more Echoes, and no Add an Echo row", () => {
    show(make({ echoFull: true, echoCount: 100 }), { onOpenEchoes: vi.fn() });
    expect(
      screen.getByText("This Moment has 100 Echoes, the most it can hold."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add an Echo" })).toBeNull();
  });

  it("links the Echo icon to the thread on the Moment page", () => {
    show(make(), { variant: "page" });
    expect(
      screen.getByRole("link", { name: "Echo" }).getAttribute("href"),
    ).toBe("/moments/m1#echoes");
  });
});

describe("the heart (AC-6)", () => {
  it("changes at once, asks for the wanted state, and uses the list the server returned", async () => {
    let resolve!: (r: SetLikeResult) => void;
    like.mockReturnValue(new Promise((r) => (resolve = r)));
    show(make());
    expect(heart().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(heart());
    expect(heart().getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("1 like")).toBeTruthy();
    expect(like).toHaveBeenCalledWith("m1", true);
    await act(async () =>
      resolve({ status: "ok", liked: true, likedBy: [me, ana] }),
    );
    expect(screen.getByText("2 likes")).toBeTruthy();
    expect(screen.getByText("Liked by You and Ana Ames")).toBeTruthy();
  });

  it("sends one request at a time and only the newest wanted state after it", async () => {
    const resolvers: ((r: SetLikeResult) => void)[] = [];
    like.mockImplementation(() => new Promise((r) => resolvers.push(r)));
    show(make());
    fireEvent.click(heart()); // like, sent
    fireEvent.click(heart()); // unlike, waits
    fireEvent.click(heart()); // like again, replaces the wait
    fireEvent.click(heart()); // unlike, replaces again
    expect(like).toHaveBeenCalledTimes(1);
    // The older reply must not change what is shown.
    await act(async () =>
      resolvers[0]({ status: "ok", liked: true, likedBy: [me] }),
    );
    expect(heart().getAttribute("aria-pressed")).toBe("false");
    expect(like).toHaveBeenCalledTimes(2);
    expect(like).toHaveBeenLastCalledWith("m1", false);
    await act(async () =>
      resolvers[1]({ status: "ok", liked: false, likedBy: [] }),
    );
    expect(heart().getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("0 likes")).toBeTruthy();
  });

  it("puts the heart back and says why when the server refuses, fails or throttles", async () => {
    like.mockResolvedValue({
      status: "error",
      message:
        "You have liked a lot of Moments. Please try again in about 15 minutes.",
    });
    show(make());
    await act(async () => {
      fireEvent.click(heart());
    });
    expect(heart().getAttribute("aria-pressed")).toBe("false");
    expect(
      screen.getByText(
        "You have liked a lot of Moments. Please try again in about 15 minutes.",
      ),
    ).toBeTruthy();

    like.mockResolvedValue({
      status: "error",
      message: "x",
      code: "not_allowed",
    });
    await act(async () => {
      fireEvent.click(heart());
    });
    expect(
      screen.getByText(
        "You can only like Moments while you are friends with Ana Ames.",
      ),
    ).toBeTruthy();

    like.mockRejectedValue(new Error("network"));
    await act(async () => {
      fireEvent.click(heart());
    });
    expect(
      screen.getByText("We could not save your like. Please try again."),
    ).toBeTruthy();
    expect(heart().getAttribute("aria-pressed")).toBe("false");
  });

  it("says the Moment is gone and disables the buttons", async () => {
    like.mockResolvedValue({ status: "gone" });
    show(make());
    await act(async () => {
      fireEvent.click(heart());
    });
    expect(
      screen.getAllByText("This Moment is no longer available.").length,
    ).toBeGreaterThan(0);
    expect((heart() as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("double tap (AC-7)", () => {
  it("likes and never unlikes, with a heart shape", async () => {
    like.mockResolvedValue({ status: "ok", liked: true, likedBy: [me] });
    const { container } = show(make({ photos: [photo(1)] }));
    const frame = container.querySelector(
      "[style*='aspect-ratio']",
    ) as HTMLElement;
    await act(async () => {
      fireEvent.doubleClick(frame);
    });
    expect(like).toHaveBeenCalledWith("m1", true);
    expect(container.querySelector("[data-like-burst]")).toBeTruthy();
    await act(async () => {
      fireEvent.doubleClick(frame);
    });
    expect(like).toHaveBeenLastCalledWith("m1", true);
    expect(heart().getAttribute("aria-pressed")).toBe("true");
  });

  it("does nothing for someone who may not like", () => {
    const { container } = show(
      make({ relation: "reader", photos: [photo(1)] }),
    );
    fireEvent.doubleClick(
      container.querySelector("[style*='aspect-ratio']") as HTMLElement,
    );
    expect(like).not.toHaveBeenCalled();
    expect(container.querySelector("[data-like-burst]")).toBeNull();
  });
});

describe("Liked by (AC-8)", () => {
  const people = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `p${i}`,
      displayName: `Pal ${i}`,
    }));

  it("shows nothing with no likes, and one or two names in full", () => {
    const { unmount } = show(make());
    expect(screen.queryByText(/Liked by/)).toBeNull();
    unmount();
    show(
      make({
        likedBy: [{ id: "p1", displayName: "Zed" }, me],
        viewerLiked: true,
      }),
    );
    expect(screen.getByText("Liked by You and Zed")).toBeTruthy();
  });

  it("puts You first, cuts to two names and opens everyone in a dialog", () => {
    show(make({ likedBy: [...people(4), me], viewerLiked: true }));
    expect(screen.getByText(/Liked by You, Pal 0 and/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "3 others" }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(
      within(dialog).getByRole("heading", { name: "Liked by", hidden: true }),
    ).toBeTruthy();
    expect(
      within(dialog).getAllByRole("listitem", { hidden: true }),
    ).toHaveLength(5);
  });

  it("names the two newest when the viewer has not liked, and reads 1 other", () => {
    show(make({ likedBy: people(3) }));
    expect(screen.getByText(/Liked by Pal 0, Pal 1 and/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 other" })).toBeTruthy();
  });
});

describe("the carousel (AC-4)", () => {
  it("keeps the frame shape of the first photo between 4:5 and 16:9 (spec 0013 AC-3)", () => {
    expect(frameRatio({ width: 100, height: 100 })).toBe(1);
    expect(frameRatio({ width: 100, height: 400 })).toBe(0.8);
    expect(frameRatio({ width: 1000, height: 100 })).toBe(16 / 9);
    expect(frameRatio(undefined)).toBeCloseTo(4 / 3);
  });

  it("shows a counter and buttons only with more than one photo, hides ends, loads the first at once", () => {
    const { container, unmount } = show(make(), { variant: "page" });
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Previous photo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous photo" })).toBeTruthy();
    const imgs = container.querySelectorAll("img");
    expect(imgs[0].getAttribute("loading")).toBe("eager");
    expect(imgs[1].getAttribute("loading")).toBe("lazy");
    unmount();
    show(make({ photos: [photo(1)] }));
    expect(screen.queryByText(/1 of 1/)).toBeNull();
    expect(screen.queryByRole("button", { name: /photo$/ })).toBeNull();
  });

  it("moves with the arrow keys", () => {
    show(make(), { variant: "page" });
    fireEvent.keyDown(
      screen.getByRole("group", { name: "Photos of Beach day" }),
      { key: "ArrowRight" },
    );
    expect(screen.getByText("2 of 3")).toBeTruthy();
  });

  it("shows the placeholder with no photo, and when a link is missing", () => {
    const { container } = show(make({ photos: [] }));
    expect(container.querySelector("img")).toBeNull();
    const second = show(
      make({ photos: [{ ...photo(1), url: null }, photo(2)] }),
    );
    expect(second.container.querySelectorAll("img").length).toBe(1);
  });

  it("offers Open photos on the Moment page only", () => {
    const onExpand = vi.fn();
    const { unmount } = show(make(), { variant: "page", onExpand });
    fireEvent.click(screen.getByRole("button", { name: "Open photos" }));
    expect(onExpand).toHaveBeenCalledWith(0);
    unmount();
    show(make());
    expect(screen.queryByRole("button", { name: "Open photos" })).toBeNull();
  });
});

describe("the feed photos (spec 0018 AC-10)", () => {
  it("shows a mosaic with one link to the Moment, and +N past three photos", () => {
    const { container, unmount } = show(make());
    expect(
      screen
        .getByRole("link", { name: "Open Beach day, 3 photos" })
        .getAttribute("href"),
    ).toBe("/moments/m1");
    expect(container.querySelectorAll("img").length).toBe(3);
    expect(screen.queryByText(/^\+/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Next photo" })).toBeNull();
    unmount();
    show(make({ photos: [1, 2, 3, 4, 5].map((n) => photo(n)) }));
    expect(screen.getByText("+2")).toBeTruthy();
  });

  it("shows two photos side by side and keeps the carousel for one", () => {
    const two = show(make({ photos: [photo(1), photo(2)] }));
    expect(two.container.querySelectorAll("img").length).toBe(2);
    two.unmount();
    const one = show(make({ photos: [photo(1)] }));
    expect(one.container.querySelector("[style*='aspect-ratio']")).toBeTruthy();
  });

  it("shows the date and place chips in the feed only", () => {
    const { unmount } = show(make());
    expect(screen.getAllByText("Goa").length).toBeGreaterThan(0);
    unmount();
    show(make({ place: undefined }));
    expect(screen.queryByText("Goa")).toBeNull();
  });
});

describe("the feed list (AC-2, AC-17)", () => {
  type Observer = { cb: (e: { isIntersecting: boolean }[]) => void };
  let observers: Observer[] = [];

  beforeEach(() => {
    observers = [];
    class FakeObserver {
      constructor(cb: Observer["cb"]) {
        observers.push({ cb });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  const posts = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) =>
      make({ id: `m${from + i}`, title: `Moment ${from + i}` }),
    );
  const list = (props: Partial<React.ComponentProps<typeof FeedList>>) =>
    render(
      <ToastProvider>
        <FeedList
          initialPosts={posts(0, 2)}
          initialCursor="c1"
          viewer={me}
          {...props}
        />
      </ToastProvider>,
    );
  const scrollToBottom = async () => {
    const last = observers[observers.length - 1];
    await act(async () => last.cb([{ isIntersecting: true }]));
  };

  it("loads the next page by itself, drops repeats, shows the end line", async () => {
    const more = vi
      .fn<(c: string) => Promise<HearthMoreResult>>()
      .mockResolvedValue({
        status: "ok",
        posts: [...posts(1, 2)],
        nextCursor: null,
      });
    list({ loadMore: more });
    await scrollToBottom();
    expect(more).toHaveBeenCalledWith("c1");
    expect(screen.getAllByRole("article")).toHaveLength(3); // m1 was already there
    expect(screen.getByText("You are all caught up")).toBeTruthy();
  });

  it("shows Loading more Moments while waiting", async () => {
    let resolve!: (r: HearthMoreResult) => void;
    const more = vi.fn(
      () => new Promise<HearthMoreResult>((r) => (resolve = r)),
    );
    list({ loadMore: more });
    await scrollToBottom();
    expect(screen.getByText("Loading more Moments")).toBeTruthy();
    await act(async () =>
      resolve({ status: "ok", posts: [], nextCursor: null }),
    );
  });

  it("stops on a failure, shows Try again, and does not retry by itself", async () => {
    const more = vi
      .fn<(c: string) => Promise<HearthMoreResult>>()
      .mockResolvedValueOnce({
        status: "error",
        message: "Something went wrong. Please try again.",
      })
      .mockResolvedValueOnce({
        status: "ok",
        posts: posts(5, 1),
        nextCursor: null,
      });
    list({ loadMore: more });
    await scrollToBottom();
    expect(
      screen.getByText("Something went wrong. Please try again."),
    ).toBeTruthy();
    expect(more).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(more).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole("article")).toHaveLength(3);
  });

  it("uses a Show more button in the mentioned section, with no end line", async () => {
    const more = vi
      .fn<(c: string) => Promise<HearthMoreResult>>()
      .mockResolvedValue({
        status: "ok",
        posts: posts(7, 1),
        nextCursor: null,
      });
    list({ loadMore: more, mode: "button" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    });
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(screen.queryByText("You are all caught up")).toBeNull();
  });
});
