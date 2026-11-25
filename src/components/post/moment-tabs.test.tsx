// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MomentTabs } from "./moment-tabs";

describe("MomentTabs (spec 0018 AC-13)", () => {
  it("shows Echoes first with both counts, and switches to Shared with", () => {
    render(
      <MomentTabs echoCount={6} companionCount={4} echoes={<p>the thread</p>} companions={<p>the people</p>} />,
    );
    expect(screen.getByRole("tab", { name: "Echoes (6)" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Shared with (4)" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.getByText("the thread").closest("[role=tabpanel]")?.hasAttribute("hidden")).toBe(false);
    expect(screen.getByText("the people").closest("[role=tabpanel]")?.hasAttribute("hidden")).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "Shared with (4)" }));
    expect(screen.getByRole("tab", { name: "Shared with (4)" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("the people").closest("[role=tabpanel]")?.hasAttribute("hidden")).toBe(false);
    // The thread stays mounted, so nothing typed in it is lost.
    expect(screen.getByText("the thread")).toBeTruthy();
  });
});
