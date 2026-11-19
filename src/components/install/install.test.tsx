// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INSTALL_DISMISSED_KEY } from "@/lib/install-dismissed";
import { InstallBanner } from "./install-banner";
import { InstallCard } from "./install-card";
import {
  InstallContext,
  InstallProvider,
  type InstallState,
} from "./install-provider";

// Spec 0008 AC-5, AC-6, AC-9, AC-10.

function state(overrides: Partial<InstallState> = {}): InstallState {
  return {
    ready: true,
    standalone: false,
    platform: "other",
    canPrompt: false,
    installed: false,
    prompt: async () => {},
    ...overrides,
  };
}

function withState(value: InstallState, ui: React.ReactNode) {
  return <InstallContext.Provider value={value}>{ui}</InstallContext.Provider>;
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("InstallCard (AC-5)", () => {
  it("shows the three steps and the sign in note on iPhone", () => {
    render(withState(state({ platform: "ios" }), <InstallCard />));
    expect(screen.getByText("Tap the Share button.")).toBeTruthy();
    expect(
      screen.getByText("Scroll down and tap Add to Home Screen."),
    ).toBeTruthy();
    expect(screen.getByText("Tap Add.")).toBeTruthy();
    expect(screen.getByText(/sign in once more/)).toBeTruthy();
  });

  it("asks to open Safari inside another app's browser", () => {
    render(withState(state({ platform: "inapp" }), <InstallCard />));
    expect(
      screen.getByText("Open Moments in Safari to install it."),
    ).toBeTruthy();
  });

  it("shows an Install button where the browser has a prompt, and uses it", () => {
    const prompt = vi.fn(async () => {});
    render(withState(state({ canPrompt: true, prompt }), <InstallCard />));
    fireEvent.click(screen.getByRole("button", { name: "Install Moments" }));
    expect(prompt).toHaveBeenCalledOnce();
  });

  it("falls back to the browser menu line when there is nothing to offer", () => {
    render(withState(state(), <InstallCard />));
    expect(screen.getByText(/Use your browser.s menu/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says Moments is installed, and nothing else, in the installed app or after installing", () => {
    const { unmount } = render(
      withState(state({ standalone: true, platform: "ios" }), <InstallCard />),
    );
    expect(
      screen.getByText("Moments is installed on this device."),
    ).toBeTruthy();
    expect(screen.queryByText("Tap the Share button.")).toBeNull();
    unmount();
    render(
      withState(state({ installed: true, canPrompt: true }), <InstallCard />),
    );
    expect(
      screen.getByText("Moments is installed on this device."),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("has an anchor for the Hearth banner to point at", () => {
    const { container } = render(withState(state(), <InstallCard />));
    expect(container.querySelector("#install")).not.toBeNull();
  });
});

describe("InstallBanner (AC-6)", () => {
  const banner = (value: InstallState) =>
    render(withState(value, <InstallBanner />));

  it("shows on iPhone with a How to install link to the Settings card", () => {
    banner(state({ platform: "ios" }));
    expect(screen.getByText("Add Moments to your home screen")).toBeTruthy();
    const link = screen.getByRole("link", { name: "How to install" });
    expect(link.getAttribute("href")).toBe("/settings/install");
  });

  it("shows an Install button where the browser has a prompt", () => {
    const prompt = vi.fn(async () => {});
    banner(state({ canPrompt: true, prompt }));
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(prompt).toHaveBeenCalledOnce();
  });

  it("stays hidden on a computer with no prompt, in the installed app, after installing, and before it is ready", () => {
    for (const value of [
      state(),
      state({ platform: "ios", standalone: true }),
      state({ platform: "ios", installed: true }),
      state({ platform: "ios", ready: false }),
    ]) {
      const { container, unmount } = banner(value);
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });

  it("Not now hides it for good on this device", () => {
    const { container, unmount } = banner(state({ platform: "ios" }));
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(container.innerHTML).toBe("");
    expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe("1");
    unmount();
    const again = banner(state({ platform: "ios" }));
    expect(again.container.innerHTML).toBe("");
  });

  it("stays hidden when browser storage is blocked", () => {
    // Some browsers throw as soon as `localStorage` is touched (private windows, blocked site data).
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    try {
      const { container } = banner(state({ platform: "ios" }));
      expect(container.innerHTML).toBe("");
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original);
    }
  });
});

describe("InstallProvider", () => {
  it("catches the browser's install prompt and hands it to the card", async () => {
    render(
      <InstallProvider>
        <InstallCard />
      </InstallProvider>,
    );
    const prompt = vi.fn(async () => {});
    const event = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt,
        userChoice: Promise.resolve({ outcome: "accepted" as const }),
      },
    );
    await act(async () => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Install Moments" }));
    });
    expect(prompt).toHaveBeenCalledOnce();
    expect(
      screen.getByText("Moments is installed on this device."),
    ).toBeTruthy();
  });

  it("falls back to the menu line after the prompt is declined", async () => {
    render(
      <InstallProvider>
        <InstallCard />
      </InstallProvider>,
    );
    const event = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt: async () => {},
        userChoice: Promise.resolve({ outcome: "dismissed" as const }),
      },
    );
    await act(async () => {
      window.dispatchEvent(event);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Install Moments" }));
    });
    expect(
      screen.queryByRole("button", { name: "Install Moments" }),
    ).toBeNull();
    expect(screen.getByText(/Use your browser.s menu/)).toBeTruthy();
  });

  it("marks the app installed when the browser says so", async () => {
    render(
      <InstallProvider>
        <InstallCard />
      </InstallProvider>,
    );
    await act(async () => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(
      screen.getByText("Moments is installed on this device."),
    ).toBeTruthy();
  });
});

describe("server markup (AC-5, AC-6)", () => {
  it("holds only the intro and no steps, buttons or banner", () => {
    const html = renderToString(
      <InstallProvider>
        <InstallBanner />
        <InstallCard />
      </InstallProvider>,
    );
    expect(html).toContain("Add Moments to your home screen so it opens like an app");
    expect(html).not.toContain("Tap the Share button");
    expect(html).not.toContain("Add Moments to your home screen</p>");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Not now");
  });
});

describe("no service worker (AC-9)", () => {
  it("is never registered by the install code", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = "src/components/install";
    for (const file of readdirSync(dir).filter(
      (f) => !f.endsWith(".test.tsx"),
    )) {
      expect(readFileSync(`${dir}/${file}`, "utf8")).not.toMatch(
        /serviceWorker\.register/,
      );
    }
  });
});
