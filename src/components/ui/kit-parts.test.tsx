// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button, buttonClass } from "./button";
import { Wordmark } from "./wordmark";

// Spec 0018 AC-4, AC-5, AC-20.

describe("Wordmark", () => {
  it("shows the camera mark and the word, with no accent dot", () => {
    const { container } = render(<Wordmark />);
    expect(container.textContent).toBe("Moments.");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("span span")).toBeNull();
  });
});

describe("Button variants", () => {
  it("has a 12px radius control and distinct secondary and quiet looks", () => {
    expect(buttonClass("primary")).toContain("rounded-control");
    expect(buttonClass("secondary")).toContain("border-border-strong");
    expect(buttonClass("quiet")).not.toContain("border-border-strong");
    expect(buttonClass("quiet")).toContain("text-accent");
  });

  it("disabled and danger render", () => {
    render(
      <>
        <Button disabled>Off</Button>
        <Button variant="danger">Delete</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Off" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });
});
