import "server-only";
import sharp from "sharp";
import { thumbKeyFor } from "@/lib/data/rules";

export type PhotoAccent = {
  /** Luminous accent for dark mode (high contrast against dark surfaces). */
  dark: string;
  /** Rich accent for light mode (high contrast against light surfaces). */
  light: string;
};

const SAMPLE_SIZE = 24;
const HUE_BINS = 18;
const CACHE_MAX = 500;
const cache = new Map<string, PhotoAccent | null>();

function cacheSet(key: string, value: PhotoAccent | null) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [
    Math.round(channel(hue + 1 / 3) * 255),
    Math.round(channel(hue) * 255),
    Math.round(channel(hue - 1 / 3) * 255),
  ];
}

function toHex([r, g, b]: [number, number, number]): string {
  return (
    "#" +
    [r, g, b]
      .map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0"))
      .join("")
  );
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function tunedHex(h: number, s: number, mode: "dark" | "light"): string {
  if (mode === "dark") {
    let l = 0.72;
    let rgb = hslToRgb(h, s, l);
    while (l < 0.88 && contrast(rgb, [18, 18, 18]) < 4.6) {
      l += 0.03;
      rgb = hslToRgb(h, s, l);
    }
    return toHex(rgb);
  }
  let l = 0.38;
  let rgb = hslToRgb(h, s, l);
  while (l > 0.22 && contrast(rgb, [245, 245, 245]) < 4.6) {
    l -= 0.03;
    rgb = hslToRgb(h, s, l);
  }
  return toHex(rgb);
}

/** Extracts a harmonized dark & light accent color from a photo buffer. */
export async function extractPhotoAccent(
  buffer: Buffer,
): Promise<PhotoAccent | undefined> {
  const { data } = await sharp(buffer)
    .rotate()
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bins = Array.from({ length: HUE_BINS }, () => ({
    weight: 0,
    cos: 0,
    sin: 0,
    sat: 0,
  }));

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const count = data.length / 3;

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    rSum += r;
    gSum += g;
    bSum += b;
    const [h, s, l] = rgbToHsl(r, g, b);
    if (s < 0.14 || l < 0.1 || l > 0.92) continue;
    const w = s * (0.4 + 0.6 * (1 - Math.abs(l - 0.5) * 1.4));
    const bin = bins[Math.floor(h / (360 / HUE_BINS)) % HUE_BINS];
    const rad = (h * Math.PI) / 180;
    bin.weight += w;
    bin.cos += Math.cos(rad) * w;
    bin.sin += Math.sin(rad) * w;
    bin.sat += s * w;
  }

  let best = bins[0];
  for (const bin of bins) {
    if (bin.weight > best.weight) best = bin;
  }

  let hue: number;
  let sat: number;
  if (best.weight > 0) {
    hue = (Math.atan2(best.sin, best.cos) * 180) / Math.PI;
    sat = Math.min(0.84, Math.max(0.44, best.sat / best.weight));
  } else if (count > 0) {
    const [avgH, avgS] = rgbToHsl(rSum / count, gSum / count, bSum / count);
    if (avgS < 0.08) return undefined;
    hue = avgH;
    sat = Math.min(0.65, Math.max(0.35, avgS));
  } else {
    return undefined;
  }

  return {
    dark: tunedHex(hue, sat, "dark"),
    light: tunedHex(hue, sat, "light"),
  };
}

/** Reads the immutable thumbnail from storage (with an in-memory cache) and returns its accent pair. */
export async function photoAccentForKey(
  key: string,
): Promise<PhotoAccent | undefined> {
  const thumbKey = thumbKeyFor(key);
  if (cache.has(thumbKey)) return cache.get(thumbKey) ?? undefined;

  try {
    const storage = await import("@/lib/storage");
    const read = (storage as { readObject?: (k: string) => Promise<Buffer> })
      .readObject;
    if (typeof read !== "function") return undefined;
    const buf = await read(thumbKey);
    const accent = await extractPhotoAccent(buf);
    cacheSet(thumbKey, accent ?? null);
    return accent;
  } catch {
    return undefined;
  }
}
