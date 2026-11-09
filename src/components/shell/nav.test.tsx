// @vitest-environment happy-dom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { badgeText, navLabel } from "./nav";
import { NavLinks } from "./nav-links";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

// Spec 0005 AC-1, AC-4

describe("badge text", () => {
  it("is hidden at 0, the number up to 9, and 9+ above", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(1)).toBe("1");
    expect(badgeText(9)).toBe("9");
    expect(badgeText(10)).toBe("9+");
    expect(badgeText(250)).toBe("9+");
  });

  it("puts the real count in the link name", () => {
    expect(navLabel("Circle", 0)).toBe("Circle");
    expect(navLabel("Circle", 1)).toBe("Circle, 1 request waiting");
    expect(navLabel("Circle", 3)).toBe("Circle, 3 requests waiting");
    expect(navLabel("Circle", 12)).toBe("Circle, 12 requests waiting");
  });
});

describe("NavLinks with a request count", () => {
  for (const variant of ["top", "tab"] as const) {
    it(`shows Circle in the ${variant} nav with a badge in its accessible name`, async () => {
      await act(async () => {
        render(<NavLinks variant={variant} badges={Promise.resolve({ "/circle": 3 })} />);
      });
      const link = await screen.findByRole("link", { name: "Circle, 3 requests waiting" });
      expect(link.getAttribute("href")).toBe("/circle");
      expect(link.querySelector("[data-badge]")?.textContent).toBe("3");
    });

    it(`shows 9+ above nine in the ${variant} nav`, async () => {
      await act(async () => {
        render(<NavLinks variant={variant} badges={Promise.resolve({ "/circle": 14 })} />);
      });
      const link = await screen.findByRole("link", { name: "Circle, 14 requests waiting" });
      expect(link.querySelector("[data-badge]")?.textContent).toBe("9+");
    });

    it(`shows no badge at 0 in the ${variant} nav`, async () => {
      await act(async () => {
        render(<NavLinks variant={variant} badges={Promise.resolve({ "/circle": 0 })} />);
      });
      const link = await screen.findByRole("link", { name: "Circle" });
      expect(link.querySelector("[data-badge]")).toBeNull();
    });
  }

  // Spec 0011 AC-1, AC-2
  it("puts the real unread count in the Notifications link name and 9+ on the badge", async () => {
    expect(navLabel("Notifications", 0)).toBe("Notifications");
    expect(navLabel("Notifications", 1)).toBe("Notifications, 1 unread");
    await act(async () => {
      render(<NavLinks variant="tab" badges={Promise.resolve({ "/circle": 2, "/notifications": 12 })} />);
    });
    const bell = await screen.findByRole("link", { name: "Notifications, 12 unread" });
    expect(bell.getAttribute("href")).toBe("/notifications");
    expect(bell.querySelector("[data-badge]")?.textContent).toBe("9+");
    // The Circle request badge is separate and unchanged.
    expect(await screen.findByRole("link", { name: "Circle, 2 requests waiting" })).toBeTruthy();
  });

  it("shows no bell badge at 0", async () => {
    await act(async () => {
      render(<NavLinks variant="top" badges={Promise.resolve({ "/notifications": 0 })} />);
    });
    const bell = await screen.findByRole("link", { name: "Notifications" });
    expect(bell.querySelector("[data-badge]")).toBeNull();
  });

  it("still lists Circle without a badges promise", () => {
    render(<NavLinks variant="top" />);
    expect(screen.getByRole("link", { name: "Circle" })).toBeTruthy();
  });
});

// Spec 0010 AC-1
describe("the top bar", () => {
  it("lists Hearth, Circle and Settings as links, and New Moment as the button on the right", async () => {
    const { TopBar } = await import("./top-bar");
    await act(async () => {
      render(<TopBar badges={Promise.resolve({ "/circle": 2 })} />);
    });
    const home = screen.getByRole("link", { name: "Moments, home" });
    expect(home.getAttribute("href")).toBe("/");
    const names = screen.getAllByRole("link").map((l) => l.textContent?.replace(/\d+$/, "").trim());
    expect(names).toContain("Hearth");
    expect(names).toContain("Settings");
    expect(names).toContain("Notifications");
    expect(screen.getByRole("link", { name: "New Moment" }).getAttribute("href")).toBe("/new");
    expect(await screen.findByRole("link", { name: "Circle, 2 requests waiting" })).toBeTruthy();
    // The current page is marked for assistive tools.
    expect(screen.getByRole("link", { name: "Hearth" }).getAttribute("aria-current")).toBe("page");
  });

  it("has no sidebar any more", async () => {
    const { AppShell } = await import("./app-shell");
    const { container } = render(<AppShell>content</AppShell>);
    expect(container.querySelector("[data-sidebar]")).toBeNull();
    expect(container.querySelector("[data-top-bar]")).toBeTruthy();
    expect(container.querySelector("[data-tab-bar]")).toBeTruthy();
  });
});
