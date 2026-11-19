// @vitest-environment happy-dom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { badgeText, navLabel } from "./nav";
import { BellLink, NavLinks, ProfileLink } from "./nav-links";

let currentPath = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/app/actions/theme", () => ({ setTheme: vi.fn() }));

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

  // Spec 0011 AC-1, AC-2, spec 0016 AC-2
  it("puts the real unread count in the bell's name and 9+ on the badge", async () => {
    expect(navLabel("Notifications", 0)).toBe("Notifications");
    expect(navLabel("Notifications", 1)).toBe("Notifications, 1 unread");
    await act(async () => {
      render(<BellLink badges={Promise.resolve({ "/circle": 2, "/notifications": 12 })} />);
    });
    const bell = await screen.findByRole("link", { name: "Notifications, 12 unread" });
    expect(bell.getAttribute("href")).toBe("/notifications");
    expect(bell.querySelector("[data-badge]")?.textContent).toBe("9+");
  });

  it("shows no bell badge at 0", async () => {
    await act(async () => {
      render(<BellLink badges={Promise.resolve({ "/notifications": 0 })} />);
    });
    const bell = await screen.findByRole("link", { name: "Notifications" });
    expect(bell.querySelector("[data-badge]")).toBeNull();
  });

  it("keeps Notifications and Settings out of the three place nav", () => {
    render(<NavLinks variant="tab" />);
    const names = screen.getAllByRole("link").map((l) => l.textContent?.trim());
    expect(names).toEqual(["Hearth", "New Moment", "Circle"]);
  });

  it("turns your picture into the Settings gear on the profile page", () => {
    currentPath = "/profile";
    try {
      render(<ProfileLink user={{ id: "u1", displayName: "Maya Rao" }} />);
      expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
      expect(screen.queryByRole("link", { name: "Your profile" })).toBeNull();
    } finally {
      currentPath = "/";
    }
  });

  it("links your picture to your profile", () => {
    render(<ProfileLink user={{ id: "u1", displayName: "Maya Rao" }} />);
    expect(screen.getByRole("link", { name: "Your profile" }).getAttribute("href")).toBe("/profile");
  });

  it("still lists Circle without a badges promise", () => {
    render(<NavLinks variant="top" />);
    expect(screen.getByRole("link", { name: "Circle" })).toBeTruthy();
  });
});

// Spec 0016 AC-1 to AC-3
describe("the top bar", () => {
  it("has the logo on the left, Hearth and Circle in the middle, and New Moment, bell and picture on the right", async () => {
    const { TopBar } = await import("./top-bar");
    await act(async () => {
      render(
        <TopBar
          badges={Promise.resolve({ "/circle": 2, "/notifications": 3 })}
          user={Promise.resolve({ id: "u1", username: "maya", displayName: "Maya Rao", sessionVersion: 1 })}
        />,
      );
    });
    expect(screen.getByRole("link", { name: "Moments, home" }).getAttribute("href")).toBe("/");
    expect((await screen.findByRole("link", { name: "Notifications, 3 unread" })).getAttribute("href")).toBe("/notifications");
    expect((await screen.findByRole("link", { name: "Your profile" })).getAttribute("href")).toBe("/profile");
    const centre = screen.getByRole("navigation", { name: "Main" });
    const names = Array.from(centre.querySelectorAll("a")).map((l) => l.textContent?.replace(/^[0-9]+/, "").trim());
    expect(names).toEqual(["Hearth", "Circle"]);
    expect(screen.getByRole("link", { name: "New Moment" }).getAttribute("href")).toBe("/new");
    expect(await screen.findByRole("link", { name: "Circle, 2 requests waiting" })).toBeTruthy();
    // The current page is marked, with the thin accent line and no pill background (spec 0012 AC-11).
    const hearth = screen.getByRole("link", { name: "Hearth" });
    expect(hearth.getAttribute("aria-current")).toBe("page");
    expect(hearth.querySelector("[data-active-line]")).toBeTruthy();
    expect(hearth.className).not.toMatch(/bg-/);
    // No account menu any more, and Settings is not in the bar (AC-3).
    expect(screen.queryByRole("button", { name: "Account menu" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
  });

  it("keeps the theme switch off the phone bar", async () => {
    const { TopBar } = await import("./top-bar");
    const { container } = render(<TopBar />);
    const wrapper = Array.from(container.querySelectorAll("[data-top-bar] div.hidden")).find((d) => d.querySelector("button"));
    expect(wrapper?.className).toContain("md:block");
  });

  it("has no sidebar any more", async () => {
    const { AppShell } = await import("./app-shell");
    const { container } = render(<AppShell>content</AppShell>);
    expect(container.querySelector("[data-sidebar]")).toBeNull();
    expect(container.querySelector("[data-top-bar]")).toBeTruthy();
    expect(container.querySelector("[data-tab-bar]")).toBeTruthy();
  });
});
