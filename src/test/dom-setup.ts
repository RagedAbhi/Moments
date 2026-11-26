import { afterEach } from "vitest";

// Only DOM tests (`// @vitest-environment happy-dom`) have a document to clean up.
if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => cleanup());

  // happy-dom has no Popover API. This small stand in opens and closes a popover and fires `toggle`
  // with `newState`, which is all the dropdown menu relies on (spec 0012). happy-dom already has the
  // `popover` attribute property; a test can delete it from the prototype to check the no Popover fallback.
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  if (!("showPopover" in proto)) {
    const fire = (el: HTMLElement, newState: "open" | "closed") => {
      const event = new Event("toggle") as Event & { newState: string };
      event.newState = newState;
      el.dispatchEvent(event);
    };
    proto.showPopover = function (this: HTMLElement) {
      if (this.hasAttribute("data-popover-open")) return;
      this.setAttribute("data-popover-open", "");
      fire(this, "open");
    };
    proto.hidePopover = function (this: HTMLElement) {
      if (!this.hasAttribute("data-popover-open")) return;
      this.removeAttribute("data-popover-open");
      fire(this, "closed");
    };
    proto.togglePopover = function (this: HTMLElement) {
      if (this.hasAttribute("data-popover-open")) (this as unknown as { hidePopover(): void }).hidePopover();
      else (this as unknown as { showPopover(): void }).showPopover();
    };
  }
}

// Spec 0023: deletes and admin changes write an audit line first, which needs the hash key.
process.env.AUDIT_SECRET ??= "test-audit-secret-0123456789abcdefghij";
