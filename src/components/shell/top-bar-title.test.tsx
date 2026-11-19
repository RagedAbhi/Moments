// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

import { TopBarTitle } from "./top-bar-title";

afterEach(cleanup);

describe("TopBarTitle", () => {
  it("keeps the Moments mark on the Hearth and on pages it does not name", () => {
    path = "/";
    render(<TopBarTitle />);
    expect(screen.getByRole("link", { name: "Moments, home" }).getAttribute("href")).toBe("/");
    cleanup();
    path = "/styleguide";
    render(<TopBarTitle />);
    expect(screen.getByRole("link", { name: "Moments, home" })).toBeTruthy();
  });

  it("names a main page with the camera mark and no back arrow", () => {
    path = "/circle";
    render(<TopBarTitle />);
    expect(screen.getByText("Circle")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Moments, home" })).toBeNull();
  });

  it("shows a back arrow and the title on a page opened from another", () => {
    for (const [p, title] of [
      ["/notifications", "Notifications"],
      ["/settings", "Settings"],
      ["/settings/appearance", "Appearance"],
      ["/settings/profile", "Edit profile"],
    ] as const) {
      path = p;
      render(<TopBarTitle />);
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
      cleanup();
    }
  });
});
