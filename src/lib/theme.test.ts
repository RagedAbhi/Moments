import { describe, expect, it } from "vitest";
import {
  THEME_COLORS,
  parsePreference,
  parseTheme,
  resolve,
  themeScript,
} from "./theme";

// AC-3, AC-4: runs the real inline script against a tiny stand in for `document`.

function runScript(cookie: string) {
  const attrs: Record<string, string> = {};
  const metas: Array<{ attrs: Record<string, string> }> = [];
  const document = {
    cookie,
    documentElement: {
      setAttribute: (k: string, v: string) => void (attrs[k] = v),
    },
    head: {
      appendChild: (m: { attrs: Record<string, string> }) => void metas.push(m),
    },
    querySelector: () => metas[0] ?? null,
    createElement: () => {
      const meta = {
        attrs: {} as Record<string, string>,
        setAttribute(k: string, v: string) {
          this.attrs[k] = v;
        },
      };
      return meta;
    },
  };
  new Function("document", themeScript)(document);
  return { attrs, meta: metas[0]?.attrs };
}

describe("theme script", () => {
  it("sets dark when there is no cookie and no way to ask the device", () => {
    const { attrs, meta } = runScript("");
    expect(attrs["data-theme"]).toBe("dark");
    expect(meta?.content).toBe(THEME_COLORS.dark);
  });

  it("sets data-theme=light when the cookie says light", () => {
    const { attrs, meta } = runScript("a=1; moments-theme=light; b=2");
    expect(attrs["data-theme"]).toBe("light");
    expect(meta?.content).toBe(THEME_COLORS.light);
  });

  it("treats a value that is not light or dark as system", () => {
    const { attrs, meta } = runScript("moments-theme=purple");
    expect(attrs["data-theme"]).toBe("dark");
    expect(meta?.content).toBe(THEME_COLORS.dark);
  });

  it("does not match a cookie that only ends in the same name", () => {
    expect(runScript("not-moments-theme=light").attrs["data-theme"]).toBe(
      "dark",
    );
  });

  it("sets data-theme=dark when the cookie says dark", () => {
    expect(runScript("moments-theme=dark").attrs["data-theme"]).toBe("dark");
  });
});

// Spec 0018 AC-6: `system` follows the device; a missing cookie is dark (new people start dark).
describe("theme script with the device setting", () => {
  function runDevice(cookie: string, deviceDark: boolean) {
    const attrs: Record<string, string> = {};
    const metas: Array<{ attrs: Record<string, string> }> = [];
    const document = {
      cookie,
      documentElement: {
        setAttribute: (k: string, v: string) => void (attrs[k] = v),
      },
      head: {
        appendChild: (m: { attrs: Record<string, string> }) =>
          void metas.push(m),
      },
      querySelector: () => metas[0] ?? null,
      createElement: () => ({
        attrs: {} as Record<string, string>,
        setAttribute(k: string, v: string) {
          this.attrs[k] = v;
        },
      }),
    };
    const window = {
      matchMedia: (q: string) => ({
        matches: q.includes("prefers-color-scheme") ? deviceDark : false,
      }),
    };
    new Function("document", "window", themeScript)(document, window);
    return { theme: attrs["data-theme"], color: metas[0]?.attrs.content };
  }

  it("is dark with no cookie, whatever the device says", () => {
    expect(runDevice("", false)).toEqual({
      theme: "dark",
      color: THEME_COLORS.dark,
    });
  });

  it("follows a light device with system", () => {
    expect(runDevice("moments-theme=system", false).theme).toBe("light");
  });

  it("follows a dark device", () => {
    expect(runDevice("moments-theme=system", true).theme).toBe("dark");
  });

  it("keeps a saved light or dark whatever the device says", () => {
    expect(runDevice("moments-theme=light", true).theme).toBe("light");
    expect(runDevice("moments-theme=dark", false).theme).toBe("dark");
  });
});

// Spec 0008 AC-7: the installed app follows the theme color too (changed 2026-11-19).
describe("theme script in the installed app", () => {
  function runStandalone(cookie: string, standalone: boolean) {
    const metas: Array<{ attrs: Record<string, string> }> = [];
    const document = {
      cookie,
      documentElement: { setAttribute: () => {} },
      head: {
        appendChild: (m: { attrs: Record<string, string> }) =>
          void metas.push(m),
      },
      querySelector: () => metas[0] ?? null,
      createElement: () => ({
        attrs: {} as Record<string, string>,
        setAttribute(k: string, v: string) {
          this.attrs[k] = v;
        },
      }),
    };
    const window = { matchMedia: () => ({ matches: standalone }) };
    new Function("document", "window", themeScript)(document, window);
    return metas[0]?.attrs.content;
  }

  it("uses the light color in the installed app on the light theme", () => {
    expect(runStandalone("moments-theme=light", true)).toBe(THEME_COLORS.light);
  });

  it("still follows the light theme in a normal browser tab", () => {
    expect(runStandalone("moments-theme=light", false)).toBe(
      THEME_COLORS.light,
    );
  });
});

describe("parseTheme", () => {
  it("falls back to dark", () => {
    expect(parseTheme(undefined)).toBe("dark");
    expect(parseTheme("purple")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
  });
});

describe("parsePreference and resolve", () => {
  it("falls back to dark and keeps light, dark and system", () => {
    expect(parsePreference(undefined)).toBe("dark");
    expect(parsePreference("purple")).toBe("dark");
    expect(parsePreference("light")).toBe("light");
    expect(parsePreference("dark")).toBe("dark");
    expect(parsePreference("system")).toBe("system");
  });

  it("resolves system from the device and keeps the others", () => {
    expect(resolve("system", true)).toBe("dark");
    expect(resolve("system", false)).toBe("light");
    expect(resolve("light", true)).toBe("light");
    expect(resolve("dark", false)).toBe("dark");
  });
});
