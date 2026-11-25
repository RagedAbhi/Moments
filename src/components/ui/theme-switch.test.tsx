// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/theme", () => ({ setTheme: vi.fn() }));
const changeThemeWithInk = vi.fn((apply: () => void, origin?: unknown) => {
  void origin;
  apply();
});
vi.mock("@/lib/ink-transition", () => ({
  changeThemeWithInk: (apply: () => void, origin?: unknown) =>
    changeThemeWithInk(apply, origin as never),
  originOf: () => ({ x: 5, y: 6 }),
}));

import { ThemeEffectToggle } from "./theme-effect-toggle";
import { ThemeSwitch } from "./theme-toggle";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  // No cookie means dark now; these tests start from "Use device setting" to keep the cycle order.
  document.cookie = "moments-theme=system; path=/";
  changeThemeWithInk.mockClear();
});
afterEach(cleanup);

describe("ThemeSwitch and the effect choice (spec 0015)", () => {
  it("switches the theme from the navbar button", async () => {
    render(<ThemeSwitch />);
    fireEvent.click(
      screen.getByRole("button", { name: "Switch to light theme" }),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(
      await screen.findByRole("button", { name: "Switch to dark theme" }),
    ).toBeTruthy();
  });

  it("cycles Light, Dark, Use device setting", () => {
    render(<ThemeSwitch />);
    fireEvent.click(screen.getByRole("button"));
    expect(document.cookie).toContain("moments-theme=light");
    fireEvent.click(screen.getByRole("button"));
    expect(document.cookie).toContain("moments-theme=dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    fireEvent.click(screen.getByRole("button"));
    expect(document.cookie).toContain("moments-theme=system");
  });

  it("plays no ink when the resolved theme does not change", () => {
    document.documentElement.setAttribute("data-theme", "light");
    render(<ThemeSwitch />);
    // system -> light while the page is already light
    fireEvent.click(screen.getByRole("button"));
    expect(changeThemeWithInk.mock.calls[0][1]).toBeUndefined();
  });

  it("plays the ink from the button by default", () => {
    render(<ThemeSwitch />);
    fireEvent.click(screen.getByRole("button"));
    expect(changeThemeWithInk.mock.calls[0][1]).toEqual({ x: 5, y: 6 });
  });

  it("switches at once when Normal is chosen in Settings", () => {
    render(
      <>
        <ThemeEffectToggle />
        <ThemeSwitch />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Normal" }));
    expect(
      screen
        .getByRole("button", { name: "Normal" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Switch to/ }));
    expect(changeThemeWithInk.mock.calls[0][1]).toBeUndefined();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
