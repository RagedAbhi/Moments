// The shape of the ink for the theme change (spec 0015). Many small blots start in a wave out from the pressed
// control, grow with rough edges and sharp fingers, and merge into one another until the screen is covered.
// Every blot is drawn as smooth curves at the screen's own size, so edges stay crisp at any resolution
// (no picture is stretched). The browser animates between the frames this file builds, so growth is continuous.
// Nothing here has a color: the mask only decides where the new theme shows.

export type InkOrigin = { x: number; y: number };

type Blob = {
  cx: number;
  cy: number;
  /** When it starts growing and how long it takes, as shares of the whole run. */
  start: number;
  span: number;
  /** Final size, turn, and stretch. */
  radius: number;
  turn: number;
  stretch: number;
  /** For each vertex, how far out it sits compared with the radius (rough edges and fingers). */
  shape: number[];
};

/** Vertices around each blot, and keyframes across the run. */
export const INK_POINTS = 28;
export const INK_KEYFRAMES = 20;

/** Small seeded random numbers, so a given seed always gives the same ink. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plans the blots for a screen of this size, spreading from `origin`. */
export function planInk(
  width: number,
  height: number,
  origin: InkOrigin,
  seed: number,
): Blob[] {
  const rand = random(seed);
  // Blots sit on a loose grid, so every point of the screen is near one, and each one grows big enough to
  // reach its neighbours. That is what guarantees full coverage at the end.
  const cell = Math.min(110, Math.max(56, Math.sqrt((width * height) / 170)));
  const reachAway = Math.max(
    Math.hypot(origin.x, origin.y),
    Math.hypot(width - origin.x, origin.y),
    Math.hypot(origin.x, height - origin.y),
    Math.hypot(width - origin.x, height - origin.y),
  );
  const blobs: Blob[] = [];
  let nearest = { index: -1, distance: Infinity };
  for (let gy = -cell / 2; gy < height + cell; gy += cell) {
    for (let gx = -cell / 2; gx < width + cell; gx += cell) {
      const cx = gx + cell / 2 + (rand() - 0.5) * cell * 0.7;
      const cy = gy + cell / 2 + (rand() - 0.5) * cell * 0.7;
      const distance = Math.hypot(cx - origin.x, cy - origin.y);
      // Blots near the control start first; the wave runs out to the far corners.
      const start = Math.min(
        0.66,
        0.62 * (distance / reachAway) + (rand() - 0.5) * 0.1,
      );
      if (distance < nearest.distance)
        nearest = { index: blobs.length, distance };
      const phases = [rand() * 6.28, rand() * 6.28, rand() * 6.28];
      const spikes = Array.from({ length: 2 + Math.floor(rand() * 3) }, () => ({
        angle: rand() * 6.28,
        height: 0.5 + rand() * 0.8,
        width: 0.12 + rand() * 0.1,
      }));
      const shape = Array.from({ length: INK_POINTS }, (_, k) => {
        const angle = (k / INK_POINTS) * Math.PI * 2;
        let m =
          1 +
          0.09 * Math.sin(3 * angle + phases[0]) +
          0.06 * Math.sin(5 * angle + phases[1]) +
          0.04 * Math.sin(9 * angle + phases[2]) +
          (rand() - 0.5) * 0.1;
        for (const s of spikes) {
          let d = Math.abs(angle - s.angle) % (Math.PI * 2);
          if (d > Math.PI) d = Math.PI * 2 - d;
          m += s.height * Math.exp(-((d / s.width) ** 2));
        }
        return m;
      });
      blobs.push({
        cx,
        cy,
        start,
        span: 0.34,
        radius: cell * (1.95 + rand() * 0.2),
        turn: rand() * 6.28,
        stretch: 0.9 + rand() * 0.22,
        shape,
      });
    }
  }
  // One blot starts exactly under the control, first of all, so the ink visibly begins there.
  const first = blobs[nearest.index];
  first.cx = origin.x;
  first.cy = origin.y;
  first.start = 0;
  first.span = 0.5;
  return blobs;
}

/** Ink grows quickly as it lands, then settles. */
const grow = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 1.8;

/** The vertices of one blot when the run is `t` (0 to 1) of the way through. */
export function blobPoints(blob: Blob, t: number): Array<[number, number]> {
  const size = blob.radius * grow((t - blob.start) / blob.span);
  const cos = Math.cos(blob.turn);
  const sin = Math.sin(blob.turn);
  return blob.shape.map((m, k) => {
    const angle = (k / INK_POINTS) * Math.PI * 2;
    const x = Math.cos(angle) * size * m * blob.stretch;
    const y = (Math.sin(angle) * size * m) / blob.stretch;
    return [blob.cx + x * cos - y * sin, blob.cy + x * sin + y * cos];
  });
}

const n = (value: number) => (Math.round(value * 10) / 10).toString();

/** A closed smooth curve through the points (Catmull-Rom turned into cubic curves). */
function curve(points: Array<[number, number]>): string {
  const count = points.length;
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 0; i < count; i++) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    d +=
      `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ` +
      `${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ` +
      `${n(p2[0])} ${n(p2[1])}`;
  }
  return `${d}Z`;
}

/**
 * The keyframes of a `clip-path` that reveals the new theme as ink. Every frame has the same shape of path,
 * so the browser can animate smoothly between them. All blots wind the same way, so where they overlap they
 * join into one shape.
 */
export function inkFrames(blobs: Blob[]): string[] {
  return Array.from({ length: INK_KEYFRAMES }, (_, j) => {
    const t = j / (INK_KEYFRAMES - 1);
    return `path("${blobs.map((blob) => curve(blobPoints(blob, t))).join("")}")`;
  });
}

/** Ink for a screen: plan it, then draw its keyframes. */
export function buildInk(
  width: number,
  height: number,
  origin: InkOrigin,
  seed = Math.floor(Math.random() * 2 ** 31),
): string[] {
  return inkFrames(planInk(width, height, origin, seed));
}
