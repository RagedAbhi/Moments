// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stubImageComplete } from "@/test/image-stub";
import { Photo } from "./photo";

// AC-9, AC-10

describe("Photo", () => {
  let restore: () => void;
  beforeEach(() => void (restore = stubImageComplete(false)));
  afterEach(() => restore());

  it("swaps to the gradient when the image fails to load", () => {
    const { container } = render(
      <Photo src="/nope.jpg" alt="Birthday" seed="m1" />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Birthday" })).toBeTruthy();
    expect(
      container.querySelector("[style*='linear-gradient']"),
    ).not.toBeNull();
  });

  it("swaps to the gradient when the image already failed before the page woke up", () => {
    restore();
    restore = stubImageComplete(true); // finished loading, but with no width: it failed
    const { container } = render(
      <Photo src="/nope.jpg" alt="Birthday" seed="m1" />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(
      container.querySelector("[style*='linear-gradient']"),
    ).not.toBeNull();
  });

  it("crops to 4:3 for a card", () => {
    const { container } = render(<Photo src="/a.jpg" alt="" seed="a" />);
    const img = container.querySelector("img")!;
    expect(img.className).toContain("aspect-[4/3]");
    expect(img.className).toContain("object-cover");
  });

  it("shows the whole photo, up to 80% of the screen height", () => {
    const { container } = render(
      <Photo src="/a.jpg" alt="" seed="a" fit="whole" />,
    );
    const img = container.querySelector("img")!;
    expect(img.className).toContain("object-contain");
    expect(img.className).toContain("max-h-[80vh]");
  });
});
