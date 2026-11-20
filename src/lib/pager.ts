// The pure parts of the Hearth and Circle pager (spec 0018 AC-25, AC-30). No DOM here, so each rule can be tested.

/** Apple's momentum projection: how far a flick at `v` px/s travels before it comes to rest. */
export function project(v: number, rate = 0.995): number {
  return ((v / 1000) * rate) / (1 - rate);
}

/** Soft resistance for a drag past the edge: the further past, the less the page follows. */
export function rubberband(overshoot: number, dimension: number): number {
  const c = 0.55;
  return (
    (Math.sign(overshoot) * (Math.abs(overshoot) * dimension * c)) /
    (dimension + c * Math.abs(overshoot))
  );
}

/**
 * Where the strip sits for a drag. Hearth (0) has a page to its right, so only a drag to the left (negative) is free;
 * Circle (1) has one to its left, so only a drag to the right (positive) is free. Past that it rubber bands.
 */
export function dragOffset(
  here: number,
  base: number,
  move: number,
  width: number,
): number {
  const lo = here === 0 ? -width : 0;
  const hi = here === 0 ? 0 : width;
  const next = base + move;
  if (next > hi) return hi + rubberband(next - hi, width);
  if (next < lo) return lo + rubberband(next - lo, width);
  return next;
}

/** The page to land on: the other one when the flick's rest point is past half the width, else stay. */
export function landingTab(
  here: number,
  x: number,
  velocity: number,
  width: number,
): number {
  const projected = x + project(velocity);
  const go = here === 0 ? projected < -width / 2 : projected > width / 2;
  return go ? 1 - here : here;
}

/** Where to settle when a drag is cut off (the app went to the background): the nearer page, with no flick. */
export function nearerTab(here: number, x: number, width: number): number {
  return landingTab(here, x, 0, width);
}

/** "undecided" until the finger has moved 10px; then sideways only if it is mostly sideways, for the whole touch. */
export function directionOf(mx: number, my: number): "undecided" | "sideways" | "other" {
  if (Math.abs(mx) < 10 && Math.abs(my) < 10) return "undecided";
  return Math.abs(mx) > Math.abs(my) * 1.5 ? "sideways" : "other";
}

/** Release speed in px/s from the last touch samples. */
export function releaseVelocity(samples: Array<{ t: number; x: number }>): number {
  if (samples.length < 2) return 0;
  const first = samples[0];
  const last = samples[samples.length - 1];
  return ((last.x - first.x) / Math.max(1, last.t - first.t)) * 1000;
}

// ---- Back swipe: "is there an earlier page of this app?" (AC-30 f) -----------------------------------------------

/** The slice of `Storage` this needs, so tests can pass a plain object. */
export type DepthStore = Pick<Storage, "getItem" | "setItem">;

const DEPTH_KEY = "moments:nav-depth";

function readDepth(store: DepthStore): number {
  try {
    const n = Number(store.getItem(DEPTH_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

/**
 * Counts the app's own page changes in one tab: a new page adds one, going back takes one off. A change the pager makes
 * with `replaceState` (Hearth to Circle) is not a new page. `history.length` cannot be used: it counts pages from
 * before the app and never goes down.
 */
export function recordPageChange(
  store: DepthStore,
  kind: "forward" | "back" | "tab",
): number {
  if (kind === "tab") return readDepth(store);
  const next = Math.max(0, readDepth(store) + (kind === "back" ? -1 : 1));
  try {
    store.setItem(DEPTH_KEY, String(next));
  } catch {
    // Storage blocked: back falls back to the Hearth.
  }
  return next;
}

export function hasEarlierPage(store: DepthStore): boolean {
  return readDepth(store) > 0;
}
