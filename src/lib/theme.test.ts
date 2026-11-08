import { describe, expect, it } from "vitest";
import { THEME_COLORS, parseTheme, themeScript } from "./theme";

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
  it("leaves the page dark when there is no cookie", () => {
    const { attrs, meta } = runScript("");
    expect(attrs["data-theme"]).toBeUndefined();
    expect(meta?.content).toBe(THEME_COLORS.dark);
  });

  it("sets data-theme=light when the cookie says light", () => {
    const { attrs, meta } = runScript("a=1; moments-theme=light; b=2");
    expect(attrs["data-theme"]).toBe("light");
    expect(meta?.content).toBe(THEME_COLORS.light);
  });

  it("ignores a value that is not light or dark", () => {
    const { attrs, meta } = runScript("moments-theme=purple");
    expect(attrs["data-theme"]).toBeUndefined();
    expect(meta?.content).toBe(THEME_COLORS.dark);
  });

  it("does not match a cookie that only ends in the same name", () => {
    expect(
      runScript("not-moments-theme=light").attrs["data-theme"],
    ).toBeUndefined();
  });
});

describe("parseTheme", () => {
  it("falls back to dark", () => {
    expect(parseTheme(undefined)).toBe("dark");
    expect(parseTheme("purple")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
  });
});
