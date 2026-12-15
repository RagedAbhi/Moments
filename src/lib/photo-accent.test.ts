import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { extractPhotoAccent } from "./photo-accent";

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("extractPhotoAccent", () => {
  it("extracts high-contrast dark and light accents from a colorful photo", async () => {
    const green = await sharp({
      create: {
        width: 48,
        height: 48,
        channels: 3,
        background: { r: 46, g: 165, b: 78 },
      },
    })
      .jpeg()
      .toBuffer();

    const accent = await extractPhotoAccent(green);
    expect(accent).toBeDefined();
    expect(accent!.dark).toMatch(/^#[0-9a-f]{6}$/);
    expect(accent!.light).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrast(accent!.dark, "#121212")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accent!.light, "#f5f5f5")).toBeGreaterThanOrEqual(4.5);
  });

  it("returns undefined for monochrome grayscale photos", async () => {
    const gray = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 120, g: 120, b: 120 },
      },
    })
      .jpeg()
      .toBuffer();

    expect(await extractPhotoAccent(gray)).toBeUndefined();
  });
});
