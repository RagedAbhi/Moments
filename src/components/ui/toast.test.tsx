// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast, type ToastInput } from "./toast";

// AC-13

const api: { show: (toast: ToastInput) => void } = { show: () => {} };
const show = (toast: ToastInput) => api.show(toast);
function Grab() {
  const toasts = useToast();
  useEffect(() => {
    api.show = toasts.show;
  });
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  render(
    <ToastProvider>
      <Grab />
    </ToastProvider>,
  );
});
afterEach(() => vi.useRealTimers());

const polite = () => document.querySelector("[role='status']")!;
const assertive = () => document.querySelector("[role='alert']")!;

describe("Toast", () => {
  it("has both live regions on the page before any toast", () => {
    expect(polite()).not.toBeNull();
    expect(assertive()).not.toBeNull();
  });

  it("puts errors in the assertive region and the rest in the polite one", () => {
    act(() => show({ message: "Saved", tone: "success" }));
    act(() => show({ message: "Broke", tone: "danger" }));
    expect(polite().textContent).toContain("Saved");
    expect(assertive().textContent).toContain("Broke");
    expect(polite().textContent).not.toContain("Broke");
  });

  it("shows at most three, pushing out the oldest", () => {
    for (const n of [1, 2, 3, 4]) act(() => show({ message: `Toast ${n}` }));
    expect(screen.queryByText("Toast 1")).toBeNull();
    for (const n of [2, 3, 4])
      expect(screen.getByText(`Toast ${n}`)).toBeTruthy();
  });

  it("dismisses itself after 5 seconds, or 8 for an error", () => {
    act(() => show({ message: "Plain" }));
    act(() => show({ message: "Error", tone: "danger" }));
    act(() => void vi.advanceTimersByTime(5100));
    expect(screen.queryByText("Plain")).toBeNull();
    expect(screen.getByText("Error")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.queryByText("Error")).toBeNull();
  });

  it("pauses while hovered and finishes the remaining time afterwards", () => {
    act(() => show({ message: "Hold on" }));
    const toast = screen.getByText("Hold on").parentElement!;
    act(() => void vi.advanceTimersByTime(3000));
    fireEvent.mouseEnter(toast);
    act(() => void vi.advanceTimersByTime(10000));
    expect(screen.getByText("Hold on")).toBeTruthy();
    fireEvent.mouseLeave(toast);
    act(() => void vi.advanceTimersByTime(1900));
    expect(screen.getByText("Hold on")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.queryByText("Hold on")).toBeNull();
  });

  it("replaces a toast that has the same id instead of duplicating it", () => {
    act(() => show({ message: "First", id: "x" }));
    act(() => show({ message: "Second", id: "x" }));
    expect(screen.queryByText("First")).toBeNull();
    expect(screen.getAllByText("Second")).toHaveLength(1);
  });

  it("can be dismissed with its button", () => {
    act(() => show({ message: "Bye" }));
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Bye")).toBeNull();
  });
});
