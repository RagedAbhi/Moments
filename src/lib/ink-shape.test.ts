import { describe, expect, it } from "vitest";
import {
  INK_KEYFRAMES,
  INK_POINTS,
  blobPoints,
  buildInk,
  inkFrames,
  planInk,
} from "./ink-shape";

const screens = [
  { width: 1280, height: 800, origin: { x: 815, y: 687 } },
  { width: 390, height: 844, origin: { x: 20, y: 20 } },
  { width: 1920, height: 1080, origin: { x: 1900, y: 1060 } },
  { width: 768, height: 1024, origin: { x: 384, y: 512 } },
];

function inside(point: [number, number], polygon: Array<[number, number]>) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi
    )
      hit = !hit;
  }
  return hit;
}

describe("ink shape (spec 0015)", () => {
  it.each(screens)(
    "covers every point of a $width by $height screen at the end (AC-12)",
    ({ width, height, origin }) => {
      for (const seed of [1, 2, 3]) {
        const blobs = planInk(width, height, origin, seed);
        const shapes = blobs.map((blob) => blobPoints(blob, 1));
        for (let y = 0; y <= height; y += 20) {
          for (let x = 0; x <= width; x += 20) {
            expect(shapes.some((shape) => inside([x, y], shape))).toBe(true);
          }
        }
      }
    },
  );

  it("starts with nothing visible and never shrinks (AC-2)", () => {
    const blobs = planInk(1280, 800, { x: 640, y: 400 }, 7);
    for (const blob of blobs) {
      const first = blobPoints(blob, 0);
      expect(new Set(first.map((p) => p.join())).size).toBe(1); // one point, no area
      let last = 0;
      for (let j = 0; j < INK_KEYFRAMES; j++) {
        const [x, y] = blobPoints(blob, j / (INK_KEYFRAMES - 1))[0];
        const reach = Math.hypot(x - blob.cx, y - blob.cy);
        expect(reach).toBeGreaterThanOrEqual(last - 1e-6);
        last = reach;
      }
    }
  });

  it("begins at the pressed control and spreads outward in a wave (AC-1)", () => {
    const origin = { x: 815, y: 687 };
    const blobs = planInk(1280, 800, origin, 11);
    const first = blobs.find((blob) => blob.start === 0)!;
    expect([first.cx, first.cy]).toEqual([origin.x, origin.y]);
    const far = Math.hypot(1280, 800);
    // Ten percent in, only blots near the control have started.
    for (const blob of blobs) {
      if (blobPoints(blob, 0.1)[0][0] !== blobPoints(blob, 0)[0][0]) {
        expect(Math.hypot(blob.cx - origin.x, blob.cy - origin.y)).toBeLessThan(
          far * 0.4,
        );
      }
    }
  });

  it("is made of many small blots, not a few giant ones (AC-2)", () => {
    const blobs = planInk(1280, 800, { x: 640, y: 400 }, 5);
    expect(blobs.length).toBeGreaterThan(150);
    for (const blob of blobs) expect(blob.radius).toBeLessThan(1280 * 0.2);
  });

  it("has rough edges: vertices vary a lot around each blot (AC-2)", () => {
    const blobs = planInk(1280, 800, { x: 640, y: 400 }, 9);
    let rough = 0;
    for (const blob of blobs) {
      if (Math.max(...blob.shape) / Math.min(...blob.shape) > 1.5) rough++;
    }
    expect(rough).toBeGreaterThan(blobs.length * 0.8);
  });

  it("gives every keyframe a path of the same shape so it can animate (AC-1)", () => {
    const frames = buildInk(1280, 800, { x: 640, y: 400 }, 3);
    expect(frames).toHaveLength(INK_KEYFRAMES);
    const outline = (frame: string) => frame.replace(/[-\d.]+/g, "#");
    for (const frame of frames) {
      expect(frame.startsWith('path("M')).toBe(true);
      expect(outline(frame)).toBe(outline(frames[0]));
    }
    const blobs = planInk(1280, 800, { x: 640, y: 400 }, 3);
    expect((frames[0].match(/Z/g) ?? []).length).toBe(blobs.length);
    expect((frames[0].match(/C/g) ?? []).length).toBe(
      blobs.length * INK_POINTS,
    );
  });

  it("gives the same ink for the same seed and different ink for another (AC-2)", () => {
    const origin = { x: 300, y: 300 };
    const a = inkFrames(planInk(800, 600, origin, 4));
    expect(inkFrames(planInk(800, 600, origin, 4))).toEqual(a);
    expect(inkFrames(planInk(800, 600, origin, 5))).not.toEqual(a);
  });
});
