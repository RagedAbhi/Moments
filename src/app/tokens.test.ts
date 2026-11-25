import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// AC-2: reads the token values from globals.css and fails if any pair drops below its ratio.

const css = readFileSync(
  new URL("./globals.css", import.meta.url),
  "utf8",
).replace(/\r\n/g, "\n");

function block(selectorStart: string): Record<string, string> {
  const start = css.indexOf(selectorStart);
  if (start < 0) throw new Error(`No block starting with ${selectorStart}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const tokens: Record<string, string> = {};
  for (const match of css
    .slice(open + 1, close)
    .matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

const themes = {
  dark: block(':root,\n[data-theme="dark"]'),
  light: block(':root[data-theme="light"]'),
};

type Rgba = [number, number, number, number];

function parse(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgb = value.match(
    /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+))?\s*\)$/,
  );
  if (rgb)
    return [
      Number(rgb[1]),
      Number(rgb[2]),
      Number(rgb[3]),
      rgb[4] === undefined ? 1 : Number(rgb[4]),
    ];
  throw new Error(`Cannot read color ${value}`);
}

function over(top: Rgba, base: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + base[i] * (1 - a)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const surfaces = ["background", "card", "raised"];
const avatars = [1, 2, 3, 4, 5, 6].map((n) => `avatar-${n}`);

for (const [name, tokens] of Object.entries(themes)) {
  const color = (token: string) => {
    if (!(token in tokens)) throw new Error(`${name} theme has no --${token}`);
    return parse(tokens[token]);
  };

  describe(`contrast, ${name} theme`, () => {
    const text: Array<[string, string]> = [];
    for (const fg of ["foreground", "muted", "accent", "danger", "success"]) {
      for (const bg of surfaces) text.push([fg, bg]);
    }
    for (const fg of ["accent", "foreground"]) text.push([fg, "accent-soft"]);
    text.push(
      ["accent-foreground", "accent"],
      ["accent-foreground", "accent-hover"],
      ["danger-foreground", "danger"],
    );
    for (const avatar of avatars) text.push(["avatar-text", avatar]);

    it.each(text)("%s on %s is at least 4.5:1", (fg, bg) => {
      expect(ratio(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
    });

    it("on-scrim is at least 4.5:1 on the scrim over black and over white", () => {
      const scrim = color("scrim");
      for (const base of [
        [0, 0, 0, 1],
        [255, 255, 255, 1],
      ] as Rgba[]) {
        expect(
          ratio(color("on-scrim"), over(scrim, base)),
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    const marks: Array<[string, string]> = [];
    for (const mark of ["border-strong", "accent"]) {
      for (const bg of surfaces) marks.push([mark, bg]);
    }
    marks.push(["accent", "accent-soft"]);
    it.each(marks)("%s on %s is at least 3:1", (mark, bg) => {
      expect(ratio(color(mark), color(bg))).toBeGreaterThanOrEqual(3);
    });
  });
}

describe("token definitions", () => {
  it("has no glass or glow tokens any more (spec 0012 AC-1)", () => {
    for (const tokens of Object.values(themes)) {
      expect(Object.keys(tokens)).not.toContain("material");
      expect(Object.keys(tokens)).not.toContain("glow");
    }
    expect(css).not.toMatch(/--material|--glow|backdrop-blur/);
  });

  it("uses the Polaroid Ink palette (design test, replaces the spec 0012 and 0018 values)", () => {
    expect(themes.dark.background).toBe("#17171a");
    expect(themes.dark.card).toBe("#26262b");
    expect(themes.dark.raised).toBe("#34343a");
    expect(themes.dark.accent).toBe("#f2f2f4");
    expect(themes.dark["accent-hover"]).toBe("#ffffff");
    expect(themes.dark["accent-soft"]).toBe("#2c2c31");
    expect(themes.light.background).toBe("#e9e8e4");
    expect(themes.light.raised).toBe("#e0ded8");
    expect(themes.light.accent).toBe("#1c1c1e");
    expect(themes.light["accent-hover"]).toBe("#3a3a3d");
    expect(themes.light["accent-soft"]).toBe("#dedcd6");
    expect(themes.light["accent-foreground"]).toBe("#ffffff");
  });

  it("has no violet accent left (spec 0018 AC-1)", () => {
    expect(css).not.toMatch(/#b99ae0|#6d4aa8|#c8aeea|#5a3a91/i);
  });

  it("defines the same tokens in both themes", () => {
    const keys = (t: Record<string, string>) =>
      Object.keys(t)
        .filter((k) => k !== "color-scheme")
        .sort();
    expect(keys(themes.light)).toEqual(keys(themes.dark));
  });
});
