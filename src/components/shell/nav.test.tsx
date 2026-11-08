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
    it(`shows Circle in the ${variant} bar with a badge in its accessible name`, async () => {
      await act(async () => {
        render(<NavLinks variant={variant} badges={Promise.resolve({ "/circle": 3 })} />);
      });
      const link = await screen.findByRole("link", { name: "Circle, 3 requests waiting" });
      expect(link.getAttribute("href")).toBe("/circle");
      expect(link.querySelector("[data-badge]")?.textContent).toBe("3");
    });

    it(`shows 9+ above nine in the ${variant} bar`, async () => {
      await act(async () => {
        render(<NavLinks variant={variant} badges={Promise.resolve({ "/circle": 14 })} />);
      });
      const link = await screen.findByRole("link", { name: "Circle, 14 requests waiting" });
      expect(link.querySelector("[data-badge]")?.textContent).toBe("9+");
    });

    it(`shows no badge at 0 in the ${variant} bar`, async () => {
      await act(async () => {
        render(<NavLinks variant={variant} badges={Promise.resolve({ "/circle": 0 })} />);
      });
      const link = await screen.findByRole("link", { name: "Circle" });
      expect(link.querySelector("[data-badge]")).toBeNull();
    });
  }

  it("still lists Circle without a badges promise", () => {
    render(<NavLinks variant="top" />);
    expect(screen.getByRole("link", { name: "Circle" })).toBeTruthy();
  });
});
