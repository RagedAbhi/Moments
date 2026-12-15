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
import type { SetLikeResult } from "@/app/actions/likes";
import { ToastProvider } from "@/components/ui/toast";
import type { FeedPost } from "@/lib/hearth";
import { FeedList } from "./feed-list";
import { Post } from "./post";

// Spec 0013 AC-2, AC-4 to AC-10: the reshaped post, its menu, the Echo panel and the date headings.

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
  thread.mockResolvedValue({
    status: "ok",
    echoes: [],
    canLike: true,
    viewer: { id: "me", displayName: "Me" },
  });
  restoreImages = stubImageComplete(false);
});
afterEach(() => {
  restoreImages();
  vi.unstubAllGlobals();
});

const me = { id: "u2", displayName: "Ben Bell" };
const ana = { id: "u1", displayName: "Ana Ames" };
const maya = { id: "u3", displayName: "Maya" };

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
    photos: [
      {
        id: "k1",
        key: "moments/m1/1.jpg",
        url: "https://s/1.jpg",
        width: 100,
        height: 100,
      },
    ],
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

describe("the reshaped post (AC-2, AC-4 to AC-8)", () => {
  it("shows no with line, a people button beside Echo, and no inline field in the feed", () => {
    show(make({ companions: [me, maya] }), { onOpenEchoes: vi.fn() });
    expect(screen.queryByText(/^with /)).toBeNull();
    expect(screen.queryByRole("form", { name: "Add an Echo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add an Echo" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "In this Moment: 2 people" }),
    ).toBeTruthy();
  });

  it("opens a list of the tagged people, with You for the viewer", () => {
    show(make({ companions: [me, maya] }), { onOpenEchoes: vi.fn() });
    fireEvent.click(
      screen.getByRole("button", { name: "In this Moment: 2 people" }),
    );
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(within(dialog).getByText("You")).toBeTruthy();
    expect(within(dialog).getByText("Maya")).toBeTruthy();
  });

  it("shows no people button when nobody else is tagged, and none on the Moment page", () => {
    const { unmount } = show(make({ companions: [] }), {
      onOpenEchoes: vi.fn(),
    });
    expect(screen.queryByRole("button", { name: /In this Moment/ })).toBeNull();
    unmount();
    show(make({ companions: [maya] }), { variant: "page" });
    expect(screen.queryByRole("button", { name: /In this Moment/ })).toBeNull();
  });

  it("shows no with line and no options menu on the Moment page", () => {
    show(make({ companions: [me, maya] }), { variant: "page" });
    expect(screen.queryByText(/^with /)).toBeNull();
    expect(screen.queryByRole("button", { name: /More options/ })).toBeNull();
  });

  it("cuts the story to 2 lines with a more link, and shows it in full on the page", () => {
    const { container, unmount } = show(make({ story: "x".repeat(130) }));
    expect(container.querySelector(".line-clamp-2")).toBeTruthy();
    expect(screen.getByRole("link", { name: "more" })).toBeTruthy();
    unmount();
    const page = show(make({ story: "x".repeat(130) }), { variant: "page" });
    expect(page.container.querySelector(".line-clamp-2")).toBeNull();
    expect(screen.queryByRole("link", { name: "more" })).toBeNull();
  });

  it("gives the title a serif voice and links it to the Moment", () => {
    show(make());
    const link = screen.getByRole("link", { name: "Beach day" });
    expect(link.getAttribute("href")).toBe("/moments/m1");
    expect(link.closest("h3")?.className).toContain("font-serif");
  });

  it("offers Copy link to everyone, no Open Moment, and Edit/Delete Moment only to the author", () => {
    const { unmount } = show(make());
    const menu = () => screen.getByRole("menu", { hidden: true });
    expect(
      within(menu()).queryByRole("menuitem", {
        name: "Open Moment",
        hidden: true,
      }),
    ).toBeNull();
    expect(
      within(menu()).getByRole("menuitem", { name: "Copy link", hidden: true }),
    ).toBeTruthy();
    expect(
      within(menu()).queryByRole("menuitem", {
        name: "Edit Moment",
        hidden: true,
      }),
    ).toBeNull();
    expect(
      within(menu()).queryByRole("menuitem", {
        name: "Delete Moment",
        hidden: true,
      }),
    ).toBeNull();
    unmount();
    show(make({ author: me }));
    const editItem = within(menu()).getByRole("menuitem", {
      name: "Edit Moment",
      hidden: true,
    });
    expect(editItem.getAttribute("href")).toBe("/moments/m1/edit");
    expect(
      within(menu()).getByRole("menuitem", {
        name: "Delete Moment",
        hidden: true,
      }),
    ).toBeTruthy();
  });

  it("copies the full address and says so, or says it could not", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    show(make());
    await act(async () => {
      fireEvent.click(
        screen.getByRole("menuitem", { name: "Copy link", hidden: true }),
      );
    });
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/moments/m1`,
    );
    expect(screen.getByText("Link copied")).toBeTruthy();

    writeText.mockRejectedValue(new Error("no"));
    document.execCommand = vi.fn(() => false);
    await act(async () => {
      fireEvent.click(
        screen.getByRole("menuitem", { name: "Copy link", hidden: true }),
      );
    });
    expect(screen.getByText("Could not copy the link")).toBeTruthy();
  });

  it("opens the Echo panel from the Echo icon and the count", () => {
    const open = vi.fn();
    show(make({ echoCount: 3 }), { onOpenEchoes: open });
    fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    expect(open).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Open 3 Echoes" }));
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("opens the panel without writing for someone who cannot add", () => {
    const open = vi.fn();
    show(make({ relation: "reader" }), { onOpenEchoes: open });
    expect(screen.queryByRole("button", { name: "Add an Echo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    expect(open).toHaveBeenCalledWith(false);
  });

  it("pops the heart only when it fills", async () => {
    like.mockResolvedValue({ status: "ok", liked: true, likedBy: [me] });
    const { container, unmount } = show(
      make({ likedBy: [me], viewerLiked: true }),
    );
    expect(container.querySelector("[data-heart-pop]")).toBeNull();
    unmount();
    const fresh = show(make());
    expect(fresh.container.querySelector("[data-heart-pop]")).toBeNull();
    await act(async () => {
      fireEvent.click(heart());
    });
    expect(fresh.container.querySelector("[data-heart-pop]")).toBeTruthy();
  });
});

describe("the Echo panel and the date headings (AC-9, AC-10)", () => {
  const list = (
    posts: FeedPost[],
    props: Partial<React.ComponentProps<typeof FeedList>> = {},
  ) =>
    render(
      <ToastProvider>
        <FeedList
          initialPosts={posts}
          initialCursor={null}
          viewer={me}
          {...props}
        />
      </ToastProvider>,
    );

  it("opens a dialog, loads the thread, and offers the field to a friend", async () => {
    thread.mockResolvedValue({
      status: "ok",
      echoes: [
        {
          id: "a",
          author: ana,
          text: "First words",
          createdAt: "2026-01-01T10:00:00.000Z",
          photoCount: 0,
          likedBy: [],
        },
        {
          id: "b",
          author: me,
          text: "Second words",
          createdAt: "2026-01-02T10:00:00.000Z",
          photoCount: 2,
          likedBy: [],
        },
      ],
      canLike: true,
      viewer: { id: "me", displayName: "Me" },
    });
    list([make()]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    });
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(
      within(dialog).getByRole("heading", { name: "Echoes", hidden: true }),
    ).toBeTruthy();
    expect(thread).toHaveBeenCalledWith("m1");
    expect(within(dialog).getByText("First words")).toBeTruthy();
    expect(
      within(dialog).getByText("2 photos, open the Moment to see them"),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("form", { name: "Add an Echo", hidden: true }),
    ).toBeTruthy();
  });

  it("shows a reader the thread with no field, and a former friend the notice", async () => {
    const { unmount } = list([make({ relation: "reader" })]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    });
    expect(
      within(screen.getByRole("dialog", { hidden: true })).queryByRole("form", {
        hidden: true,
      }),
    ).toBeNull();
    unmount();
    list([make({ relation: "former_friend" })]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    });
    expect(
      within(screen.getByRole("dialog", { hidden: true })).getByText(
        /while you are friends with Ana Ames/,
      ),
    ).toBeTruthy();
  });

  it("shows Try again on a failed load, then the gone message for a missing Moment", async () => {
    thread.mockResolvedValueOnce({
      status: "error",
      message: "Something went wrong. Please try again.",
    });
    list([make()]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    });
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(
      within(dialog).getByText("Something went wrong. Please try again."),
    ).toBeTruthy();
    thread.mockResolvedValueOnce({ status: "gone" });
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Try again", hidden: true }),
      );
    });
    expect(
      within(dialog).getByText("This Moment is no longer available."),
    ).toBeTruthy();
    // The card behind it says so too.
    expect(
      screen.getAllByText("This Moment is no longer available.").length,
    ).toBeGreaterThan(1);
  });

  it("groups the main feed under Today, Yesterday and a month, once, newest first", () => {
    const day = (n: number) =>
      new Date(Date.now() - n * 86_400_000).toISOString();
    const posts = [
      make({ id: "m1", title: "One", sharedAt: day(0) }),
      make({ id: "m2", title: "Two", sharedAt: day(0) }),
      make({ id: "m3", title: "Three", sharedAt: day(1) }),
      make({
        id: "m4",
        title: "Four",
        sharedAt: new Date(2020, 2, 3, 12).toISOString(),
      }),
    ];
    list(posts, { grouped: true });
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(headings).toEqual(["Today", "Yesterday", "March 2020"]);
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });

  it("shows no group headings when it is not grouped", () => {
    list([make()]);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});
