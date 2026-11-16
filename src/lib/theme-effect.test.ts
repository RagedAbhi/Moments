// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  THEME_EFFECT_KEY,
  parseThemeEffect,
  readThemeEffect,
  saveThemeEffect,
  subscribeThemeEffect,
} from "./theme-effect";

beforeEach(() => window.localStorage.clear());

describe("theme effect (spec 0015)", () => {
  it("means ink unless normal was saved", () => {
    expect(parseThemeEffect(undefined)).toBe("ink");
    expect(parseThemeEffect("nonsense")).toBe("ink");
    expect(parseThemeEffect("normal")).toBe("normal");
    expect(readThemeEffect()).toBe("ink");
  });

  it("remembers the choice and tells listeners", () => {
    const onChange = vi.fn();
    const stop = subscribeThemeEffect(onChange);
    saveThemeEffect("normal");
    expect(window.localStorage.getItem(THEME_EFFECT_KEY)).toBe("normal");
    expect(readThemeEffect()).toBe("normal");
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
    saveThemeEffect("ink");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("falls back to ink when storage is blocked", () => {
    const spy = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    expect(readThemeEffect()).toBe("ink");
    spy.mockRestore();
  });
});
