// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  setTabOverride,
  setTabPending,
  tabIndex,
  useTabIndex,
  useTabPath,
} from "./tab-store";

// Spec 0018 AC-28 and AC-30: the tab bar and the title read the page on screen, and the page it is heading to.

afterEach(() => {
  act(() => {
    setTabOverride(null);
    setTabPending(null);
  });
});

describe("tabIndex", () => {
  it("is 1 for Circle and 0 for everything else", () => {
    expect(tabIndex("/circle")).toBe(1);
    expect(tabIndex("/circle/")).toBe(1);
    expect(tabIndex("/")).toBe(0);
    expect(tabIndex("/notifications")).toBe(0);
  });
});

describe("useTabPath", () => {
  it("is the address when the pager has no opinion", () => {
    const { result } = renderHook(() => useTabPath("/"));
    expect(result.current).toBe("/");
  });

  it("shows the page the pager is heading to as soon as it is decided", () => {
    const { result } = renderHook(() => useTabPath("/"));
    act(() => setTabPending(1));
    expect(result.current).toBe("/circle");
    act(() => setTabPending(null));
    expect(result.current).toBe("/");
  });

  it("shows the pager's settled page when the address lags behind", () => {
    const { result } = renderHook(() => useTabPath("/"));
    act(() => setTabOverride(1));
    expect(result.current).toBe("/circle");
  });

  it("never changes any other page", () => {
    const { result } = renderHook(() => useTabPath("/notifications"));
    act(() => setTabPending(1));
    expect(result.current).toBe("/notifications");
  });

  it("keeps a missing address missing", () => {
    const { result } = renderHook(() => useTabPath(null));
    act(() => setTabPending(1));
    expect(result.current).toBeNull();
  });
});

describe("useTabIndex", () => {
  it("is the settled choice, else the address, and ignores a pending one", () => {
    const { result } = renderHook(() => useTabIndex("/"));
    expect(result.current).toBe(0);
    act(() => setTabPending(1));
    expect(result.current).toBe(0);
    act(() => setTabOverride(1));
    expect(result.current).toBe(1);
  });
});
