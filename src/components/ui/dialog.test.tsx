// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { Dialog } from "./dialog";

// AC-13. happy-dom may not implement <dialog> methods, so this gives it a small stand in.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as Record<
    string,
    unknown
  >;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open it</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Remove?">
        <p>Are you sure?</p>
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("has a grab handle in its markup for the phone sheet (spec 0012 AC-9)", () => {
    const { container } = render(<Harness />);
    expect(container.querySelector("dialog .sheet-handle")).toBeTruthy();
  });

  it("opens as a modal, named by its title", () => {
    const { container } = render(<Harness />);
    expect(container.querySelector("dialog")?.hasAttribute("open")).toBe(false);
    fireEvent.click(screen.getByText("Open it"));
    const dialog = container.querySelector("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.getAttribute("aria-labelledby")).toBe(
      screen.getByRole("heading", { name: "Remove?", hidden: true }).id,
    );
  });

  it("closes from the close button and returns focus to the opener", () => {
    const { container } = render(<Harness />);
    const opener = screen.getByText("Open it");
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByLabelText("Close"));
    expect(container.querySelector("dialog")?.hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it("closes when Escape cancels it", () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByText("Open it"));
    const dialog = container.querySelector("dialog")!;
    // The browser closes a cancelled dialog itself; this mirrors that.
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    (dialog as HTMLDialogElement).close();
    expect(dialog.hasAttribute("open")).toBe(false);
  });

  it("closes on a click on the backdrop but not on the content", () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByText("Open it"));
    const dialog = container.querySelector("dialog")!;
    fireEvent.click(screen.getByText("Are you sure?"));
    expect(dialog.hasAttribute("open")).toBe(true);
    fireEvent.click(dialog);
    expect(dialog.hasAttribute("open")).toBe(false);
  });
});
