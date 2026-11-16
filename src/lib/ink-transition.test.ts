// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INK_KEYFRAMES } from "./ink-shape";
import { INK_DURATION_MS, changeThemeWithInk } from "./ink-transition";

type Fake = {
  ready: Promise<void>;
  finished: Promise<void>;
  finish: () => void;
  skipTransition: ReturnType<typeof vi.fn>;
};

const animate = vi.fn();

function mockEnvironment({ reduced = false, supported = true } = {}) {
  const runs: Fake[] = [];
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduced }) as never;
  Element.prototype.animate = animate as never;
  if (supported) {
    document.startViewTransition = vi.fn((update: () => void) => {
      update();
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const run: Fake = {
        ready: Promise.resolve(),
        finished,
        finish,
        skipTransition: vi.fn(() => finish()),
      };
      runs.push(run);
      return run as never;
    }) as never;
  } else {
    // @ts-expect-error remove the browser feature
    delete document.startViewTransition;
  }
  return runs;
}

const origin = { x: 100, y: 50 };
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  animate.mockClear();
  document.documentElement.className = "";
  Object.defineProperty(document.documentElement, "clientWidth", {
    value: 400,
    configurable: true,
  });
  Object.defineProperty(document.documentElement, "clientHeight", {
    value: 800,
    configurable: true,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("changeThemeWithInk (spec 0015)", () => {
  it("plays ink, applies once and cleans up afterwards (AC-1, AC-7, AC-8)", async () => {
    const runs = mockEnvironment();
    const apply = vi.fn();
    changeThemeWithInk(apply, origin);
    const root = document.documentElement;
    expect(apply).toHaveBeenCalledTimes(1);
    expect(root.classList.contains("theme-ink")).toBe(true);
    await flush();
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0];
    expect(keyframes.clipPath).toHaveLength(INK_KEYFRAMES);
    expect(options.duration).toBe(INK_DURATION_MS);
    expect(options.pseudoElement).toBe("::view-transition-new(root)");
    runs[0].finish();
    await runs[0].finished;
    await flush();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(root.classList.contains("theme-ink")).toBe(false);
  });

  it("switches instantly with reduced motion (AC-6)", () => {
    mockEnvironment({ reduced: true });
    const apply = vi.fn();
    changeThemeWithInk(apply, origin);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(document.startViewTransition).toHaveBeenCalledTimes(0);
    expect(document.documentElement.classList.contains("theme-ink")).toBe(
      false,
    );
  });

  it("switches instantly when the browser has no view transitions (AC-6)", () => {
    mockEnvironment({ supported: false });
    const apply = vi.fn();
    changeThemeWithInk(apply, origin);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(animate).not.toHaveBeenCalled();
  });

  it("switches instantly with no origin (AC-7)", () => {
    mockEnvironment();
    const apply = vi.fn();
    changeThemeWithInk(apply);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(document.startViewTransition).toHaveBeenCalledTimes(0);
  });

  it("still applies once when the browser throws (AC-6, AC-7)", () => {
    mockEnvironment();
    document.startViewTransition = vi.fn(() => {
      throw new Error("not now");
    }) as never;
    const apply = vi.fn();
    changeThemeWithInk(apply, origin);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains("theme-ink")).toBe(
      false,
    );
  });

  it("lets a second press end the first run and start its own (AC-9)", async () => {
    const runs = mockEnvironment();
    const first = vi.fn();
    const second = vi.fn();
    changeThemeWithInk(first, origin);
    changeThemeWithInk(second, { x: 10, y: 10 });
    expect(runs[0].skipTransition).toHaveBeenCalledTimes(1);
    await runs[0].finished;
    await flush();
    // The first run ending must not clear what the second run is using.
    expect(document.documentElement.classList.contains("theme-ink")).toBe(true);
    runs[1].finish();
    await runs[1].finished;
    await flush();
    expect(document.documentElement.classList.contains("theme-ink")).toBe(
      false,
    );
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
