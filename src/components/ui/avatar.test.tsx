// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { avatarIndex } from "@/lib/hash";
import { initials } from "@/lib/initials";
import { Avatar, AvatarStack } from "./avatar";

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

describe("AvatarStack", () => {
  const people = Array.from({ length: 7 }, (_, i) => ({
    id: `p${i}`,
    displayName: `Person ${i}`,
  }));

  it("shows four circles then +N for the rest", () => {
    const { container } = render(<AvatarStack people={people} />);
    expect(container.textContent).toContain("+3");
    expect(container.querySelectorAll("span.rounded-full").length).toBe(5);
  });

  it("shows no chip when everyone fits", () => {
    const { container } = render(<AvatarStack people={people.slice(0, 4)} />);
    expect(container.textContent).not.toContain("+");
  });
});
