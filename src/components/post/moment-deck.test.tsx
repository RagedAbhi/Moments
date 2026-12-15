// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { FeedPost } from "@/lib/hearth";
import { MomentDeck } from "./moment-deck";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/actions/hearth", () => ({ loadMoreHearthAction: vi.fn() }));
vi.mock("@/app/actions/likes", () => ({ setLikeAction: vi.fn() }));
vi.mock("@/app/actions/echoes", () => ({
  addEchoAction: vi.fn(),
  prepareEchoAction: vi.fn(async () => ({
    status: "ok",
    echoId: "e1",
    people: [],
  })),
  loadEchoThreadAction: vi.fn(async () => ({
    status: "ok",
    echoes: [],
    canLike: true,
    viewer: { id: "u1", displayName: "Kunika" },
  })),
}));
vi.mock("@/app/actions/moments", () => ({
  deleteMomentAction: vi.fn(),
  fullPhotoUrlAction: vi.fn(),
}));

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
});

const viewer = { id: "u1", displayName: "Kunika" };

function post(
  id: string,
  title: string,
  accent?: FeedPost["accent"],
): FeedPost {
  return {
    id,
    title,
    eventDate: "2026-06-05",
    place: "Kalimpong",
    story: "A good day",
    href: `/moments/${id}`,
    sharedAt: "2026-06-05T10:00:00.000Z",
    author: viewer,
    companions: [],
    photos: [],
    likedBy: [],
    viewerLiked: false,
    relation: "friend",
    echoCount: 0,
    echoFull: false,
    latestEchoes: [],
    accent,
  };
}

describe("MomentDeck vertical carousel", () => {
  it("scrolls vertically via Next/Previous buttons and ArrowUp/ArrowDown keys", () => {
    render(
      <ToastProvider>
        <MomentDeck
          initialPosts={[
            post("m1", "First"),
            post("m2", "Second"),
            post("m3", "Third"),
          ]}
          initialCursor={null}
          viewer={viewer}
        />
      </ToastProvider>,
    );

    const track = screen.getByRole("list", { name: "Moments" });
    Object.defineProperty(track, "clientHeight", {
      value: 600,
      configurable: true,
    });
    Array.from(track.children).forEach((child, idx) => {
      Object.defineProperty(child, "offsetTop", {
        value: 100 + idx * 412,
        configurable: true,
      });
      Object.defineProperty(child, "offsetHeight", {
        value: 400,
        configurable: true,
      });
    });

    const scrollTo = vi.fn();
    track.scrollTo = scrollTo;

    // Next Moment scrolls vertically to the second card centered.
    fireEvent.click(screen.getByRole("button", { name: "Next Moment" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 412, behavior: "smooth" });
    expect(
      screen.getByRole("button", { name: "Previous Moment" }),
    ).toBeTruthy();

    // ArrowDown moves to third card, ArrowUp moves back to second.
    fireEvent.keyDown(track, { key: "ArrowDown" });
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 824, behavior: "smooth" });
    fireEvent.keyDown(track, { key: "ArrowUp" });
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 412, behavior: "smooth" });
  });

  it("applies active post accent CSS variables to :root and cleans up on unmount", () => {
    const { unmount } = render(
      <ToastProvider>
        <MomentDeck
          initialPosts={[
            post("m1", "Green", { dark: "#7ce098", light: "#1f6b36" }),
            post("m2", "Warm", { dark: "#f2a379", light: "#9a3b14" }),
          ]}
          initialCursor={null}
          viewer={viewer}
        />
      </ToastProvider>,
    );

    const style = document.documentElement.style;
    expect(style.getPropertyValue("--home-accent-dark")).toBe("#7ce098");
    expect(style.getPropertyValue("--home-accent-light")).toBe("#1f6b36");

    fireEvent.click(screen.getByRole("button", { name: "Next Moment" }));
    expect(style.getPropertyValue("--home-accent-dark")).toBe("#f2a379");
    expect(style.getPropertyValue("--home-accent-light")).toBe("#9a3b14");

    unmount();
    expect(style.getPropertyValue("--home-accent-dark")).toBe("");
    expect(style.getPropertyValue("--home-accent-light")).toBe("");
  });
});
