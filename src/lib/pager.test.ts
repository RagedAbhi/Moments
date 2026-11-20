import { describe, expect, it } from "vitest";
import {
  directionOf,
  dragOffset,
  hasEarlierPage,
  landingTab,
  nearerTab,
  project,
  recordPageChange,
  releaseVelocity,
  rubberband,
} from "./pager";

// Spec 0018 AC-25 and AC-30.

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("project", () => {
  it("is zero for no speed and grows with speed", () => {
    expect(project(0)).toBe(0);
    expect(project(1000)).toBeCloseTo(199, 0);
    expect(project(-1000)).toBeCloseTo(-199, 0);
  });
});

describe("rubberband", () => {
  it("always gives less than the overshoot and keeps the sign", () => {
    const out = rubberband(100, 400);
    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThan(100);
    expect(rubberband(-100, 400)).toBeCloseTo(-out);
  });
  it("is zero with no overshoot", () => {
    expect(rubberband(0, 400)).toBe(0);
  });
});

describe("dragOffset", () => {
  it("follows the finger toward the free side", () => {
    expect(dragOffset(0, 0, -120, 400)).toBe(-120);
    expect(dragOffset(1, 0, 120, 400)).toBe(120);
  });
  it("resists toward the side with no page", () => {
    const x = dragOffset(0, 0, 100, 400);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(100);
  });
  it("never goes past a full page on the free side without resisting", () => {
    expect(dragOffset(0, 0, -400, 400)).toBe(-400);
    expect(dragOffset(0, 0, -500, 400)).toBeGreaterThan(-500);
  });
});

describe("landingTab", () => {
  it("stays when the drag is short and slow", () => {
    expect(landingTab(0, -50, -100, 400)).toBe(0);
  });
  it("goes when the drag is past half the width", () => {
    expect(landingTab(0, -250, 0, 400)).toBe(1);
    expect(landingTab(1, 250, 0, 400)).toBe(0);
  });
  it("goes on a short fast flick", () => {
    expect(landingTab(0, -60, -1500, 400)).toBe(1);
  });
  it("comes back when the flick is toward the page you came from", () => {
    expect(landingTab(0, -250, 1500, 400)).toBe(0);
  });
});

describe("nearerTab", () => {
  it("lands on the nearer page with no flick (an interrupted drag)", () => {
    expect(nearerTab(0, -300, 400)).toBe(1);
    expect(nearerTab(0, -100, 400)).toBe(0);
    expect(nearerTab(1, 100, 400)).toBe(1);
  });
});

describe("directionOf", () => {
  it("waits until the finger has moved 10px", () => {
    expect(directionOf(5, 3)).toBe("undecided");
  });
  it("is sideways only when mostly sideways", () => {
    expect(directionOf(30, 5)).toBe("sideways");
    expect(directionOf(30, 25)).toBe("other");
    expect(directionOf(2, 40)).toBe("other");
  });
});

describe("releaseVelocity", () => {
  it("is px per second over the samples", () => {
    expect(
      releaseVelocity([
        { t: 0, x: 0 },
        { t: 100, x: -50 },
      ]),
    ).toBeCloseTo(-500);
  });
  it("is zero with fewer than two samples", () => {
    expect(releaseVelocity([{ t: 0, x: 0 }])).toBe(0);
  });
});

describe("back swipe page count", () => {
  it("has no earlier page at first", () => {
    expect(hasEarlierPage(memory())).toBe(false);
  });
  it("counts new pages and takes one off on back", () => {
    const store = memory();
    recordPageChange(store, "forward");
    recordPageChange(store, "forward");
    expect(hasEarlierPage(store)).toBe(true);
    recordPageChange(store, "back");
    recordPageChange(store, "back");
    expect(hasEarlierPage(store)).toBe(false);
  });
  it("never goes below zero", () => {
    const store = memory();
    expect(recordPageChange(store, "back")).toBe(0);
  });
  it("does not count a tab switch as a page", () => {
    const store = memory();
    recordPageChange(store, "tab");
    expect(hasEarlierPage(store)).toBe(false);
  });
  it("falls back to no earlier page when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(hasEarlierPage(blocked)).toBe(false);
    expect(() => recordPageChange(blocked, "forward")).not.toThrow();
  });
});
