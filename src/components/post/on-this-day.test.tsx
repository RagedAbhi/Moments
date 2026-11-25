// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OnThisDayResult } from "@/app/actions/hearth";
import { stubImageComplete } from "@/test/image-stub";
import { OnThisDay } from "./on-this-day";

// Spec 0013 AC-11.

const load =
  vi.fn<(m: number, d: number, y: number) => Promise<OnThisDayResult>>();
vi.mock("@/app/actions/hearth", () => ({
  loadOnThisDayAction: (m: number, d: number, y: number) => load(m, d, y),
}));

let restore: () => void;
beforeEach(() => {
  load.mockReset();
  restore = stubImageComplete(false);
});
afterEach(() => restore());

describe("OnThisDay", () => {
  it("asks with the viewer's own month, day and year and shows tiles with the year", async () => {
    load.mockResolvedValue({
      status: "ok",
      tiles: [
        {
          id: "m1",
          title: "Beach day",
          eventDate: "2024-11-13",
          year: "2024",
          photoUrl: "https://s/1.jpg",
        },
        {
          id: "m2",
          title: "",
          eventDate: "2019-11-13",
          year: "2019",
          photoUrl: null,
        },
      ],
    });
    await act(async () => {
      render(<OnThisDay />);
    });
    const now = new Date();
    expect(load).toHaveBeenCalledWith(
      now.getMonth() + 1,
      now.getDate(),
      now.getFullYear(),
    );
    // Design test (Album opening): one open line, "Once upon today", the first Moment and how many more.
    expect(
      screen.getByRole("region", { name: /once upon today/i }),
    ).toBeTruthy();
    const years = now.getFullYear() - 2024;
    expect(
      screen.getByText(
        `Beach day, ${years <= 1 ? "one year ago" : `${years} years ago`}`,
        { exact: false },
      ),
    ).toBeTruthy();
    expect(screen.getByText("· and 1 more", { exact: false })).toBeTruthy();
    // Collapsed: the tiles open from the line.
    expect(screen.queryByRole("link", { name: "Beach day, 2024" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(
      screen
        .getByRole("link", { name: "Beach day, 2024" })
        .getAttribute("href"),
    ).toBe("/moments/m1");
    expect(
      screen.getByRole("link", { name: "Moment from 13 November 2019, 2019" }),
    ).toBeTruthy();
  });

  it("shows nothing when there are none, when the load fails, and when signed out", async () => {
    const results: OnThisDayResult[] = [
      { status: "ok", tiles: [] },
      { status: "error", message: "x" },
      { status: "signed_out" },
    ];
    for (const result of results) {
      load.mockResolvedValue(result);
      const { container, unmount } = render(<OnThisDay />);
      await act(async () => {});
      expect(container.innerHTML).toBe("");
      unmount();
    }
    load.mockRejectedValue(new Error("network"));
    const { container } = render(<OnThisDay />);
    await act(async () => {});
    expect(container.innerHTML).toBe("");
  });
});
