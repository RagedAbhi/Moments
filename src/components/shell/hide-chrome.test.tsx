// @vitest-environment happy-dom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HideChrome } from "./hide-chrome";

describe("HideChrome", () => {
  it("marks the page while it shows and takes the mark off when it goes away", () => {
    const { unmount } = render(<HideChrome />);
    expect(document.documentElement.hasAttribute("data-hide-chrome")).toBe(true);
    unmount();
    expect(document.documentElement.hasAttribute("data-hide-chrome")).toBe(false);
  });
});
