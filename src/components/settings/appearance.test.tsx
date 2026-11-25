// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/theme", () => ({ setTheme: vi.fn() }));
vi.mock("@/lib/ink-transition", () => ({
  changeThemeWithInk: (apply: () => void) => apply(),
  originOf: () => ({ x: 0, y: 0 }),
}));

import { AppearanceChoices, AppearanceLine } from "./appearance";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.cookie = "moments-theme=; path=/; max-age=0";
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});
afterEach(cleanup);

describe("Appearance (spec 0018 AC-18, AC-22)", () => {
  it("shows the three choices as a labelled radio group and checks the saved one", () => {
    render(<AppearanceChoices />);
    expect(
      screen.getByRole("radiogroup", { name: "Choose your mood" }),
    ).toBeTruthy();
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Light"),
      expect.stringContaining("Dark"),
      expect.stringContaining("Use device setting"),
    ]);
    // No cookie means Dark (the default for new people).
    expect(
      screen
        .getByRole("radio", { name: /^Dark/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("saves the pressed choice and the list line follows it", () => {
    render(
      <>
        <AppearanceLine />
        <AppearanceChoices />
      </>,
    );
    fireEvent.click(screen.getByRole("radio", { name: /^Dark/ }));
    expect(
      screen.getByRole("radio", { name: /^Dark/ }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.cookie).toContain("moments-theme=dark");
  });

  it("switches the theme when a preview card is pressed", () => {
    render(<AppearanceChoices />);
    fireEvent.click(
      screen.getByRole("button", { name: "Switch to light theme" }),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(
      screen
        .getByRole("button", { name: "Switch to light theme" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "Switch to dark theme" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    fireEvent.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });
});
