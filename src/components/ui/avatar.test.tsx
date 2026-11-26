// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { avatarIndex } from "@/lib/hash";
import { initials } from "@/lib/initials";
import { Avatar } from "./avatar";

// AC-11

describe("initials", () => {
  it.each([
    ["Maya Rao", "MR"],
    ["Maya", "M"],
    ["  maya   rao khan ", "MR"],
    ["😀 !!!", "?"],
    ["", "?"],
    ["Éva Çelik", "ÉÇ"],
    ["- Maya", "M"],
  ])("%j gives %s", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});

describe("Avatar", () => {
  it("gives the same person the same color every time", () => {
    expect(avatarIndex("user-42")).toBe(avatarIndex("user-42"));
    const first = render(<Avatar id="user-42" displayName="Maya Rao" />)
      .container.innerHTML;
    const second = render(<Avatar id="user-42" displayName="Maya Rao" />)
      .container.innerHTML;
    expect(first).toBe(second);
  });

  it("stays within the six avatar colors", () => {
    for (let i = 0; i < 200; i++)
      expect(avatarIndex(`id-${i}`)).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 200; i++)
      expect(avatarIndex(`id-${i}`)).toBeLessThanOrEqual(6);
  });

  it("shows the initials and is named for screen readers", () => {
    render(<Avatar id="u1" displayName="Maya Rao" />);
    expect(screen.getByRole("img", { name: "Maya Rao" }).textContent).toBe(
      "MR",
    );
  });
});

describe("Avatar for a former member (spec 0021 AC-9)", () => {
  it("shows a plain circle with no initials and no person colour", () => {
    const { container } = render(<Avatar id="user-42" displayName="Former member" former />);
    const circle = container.firstElementChild as HTMLElement;
    expect(circle.textContent).toBe("");
    expect(circle.className).toContain("bg-raised");
    expect(circle.className).not.toMatch(/bg-avatar-\d/);
  });
});
