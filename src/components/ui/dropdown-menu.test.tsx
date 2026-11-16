// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DropdownButton,
  DropdownLink,
  DropdownMenu,
  DropdownRadio,
} from "./dropdown-menu";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// Spec 0012 AC-8

function setup() {
  render(
    <DropdownMenu label="Account menu" trigger={<span>Me</span>} fallbackHref="/settings">
      <DropdownLink href="/settings">Settings</DropdownLink>
      <DropdownRadio checked onClick={() => {}}>
        Dark
      </DropdownRadio>
      <DropdownButton tone="danger">Remove</DropdownButton>
    </DropdownMenu>,
  );
  const trigger = screen.getByRole("button", { name: "Account menu" });
  const panel = document.querySelector<HTMLElement>("[popover]")!;
  return { trigger, panel };
}

const items = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"],[role="menuitemradio"]'));

describe("DropdownMenu", () => {
  it("opens with ArrowDown on the trigger and focuses the first item", () => {
    const { trigger, panel } = setup();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(panel.hasAttribute("data-popover-open")).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(items()[0]);
  });

  it("moves with the arrow keys, Home and End, wrapping around", () => {
    const { trigger, panel } = setup();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(panel, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items()[1]);
    fireEvent.keyDown(panel, { key: "End" });
    expect(document.activeElement).toBe(items()[2]);
    fireEvent.keyDown(panel, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(panel, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items()[2]);
    fireEvent.keyDown(panel, { key: "Home" });
    expect(document.activeElement).toBe(items()[0]);
  });

  it("closes on Tab and returns focus to the trigger", () => {
    const { trigger, panel } = setup();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(panel, { key: "Tab" });
    expect(panel.hasAttribute("data-popover-open")).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("closes when an item is chosen", () => {
    const { trigger, panel } = setup();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(items()[2]);
    expect(panel.hasAttribute("data-popover-open")).toBe(false);
  });

  it("uses menu roles and marks the destructive item", () => {
    const { panel } = setup();
    expect(panel.getAttribute("role")).toBe("menu");
    expect(items().map((i) => i.getAttribute("role"))).toEqual(["menuitem", "menuitemradio", "menuitem"]);
    expect(items()[1].getAttribute("aria-checked")).toBe("true");
    expect(items()[2].className).toContain("text-danger");
  });

  it("falls back to a link to Settings when the browser has no Popover API", async () => {
    const proto = HTMLElement.prototype;
    const saved = Object.getOwnPropertyDescriptor(proto, "popover");
    delete (proto as unknown as Record<string, unknown>).popover;
    try {
      await act(async () => {
        render(
          <DropdownMenu label="Account menu" trigger={<span>Me</span>} fallbackHref="/settings">
            <DropdownLink href="/settings">Settings</DropdownLink>
          </DropdownMenu>,
        );
      });
      const link = screen.getByRole("link", { name: "Account menu" });
      expect(link.getAttribute("href")).toBe("/settings");
    } finally {
      if (saved) Object.defineProperty(proto, "popover", saved);
    }
  });
});
