# 0015. Ink reveal for the theme change

**Date**: 2026-11-14
**Status**: In Progress

## Summary

When you switch between light and dark, the new theme now spreads from the button you pressed like ink on paper, in branching shapes with rough edges, until it covers the whole screen in about 1.2 seconds. The ink is the new theme itself, so it uses the app's own colors and nothing new is added. The shape comes from a strip of ink pictures drawn once by a build script, so it looks organic and costs almost nothing while it plays. Browsers without the feature, and people who ask for less motion, get the instant switch they have today.

## Context

The theme lives on `<html data-theme>`. One function, `applyTheme` in `src/components/ui/theme-toggle.tsx`, sets the attribute, the browser bar color and the cookies, and three places call it: the Settings toggle, the auth screens toggle and the account menu. Colors come only from tokens in `src/app/globals.css`, so one attribute change repaints the whole page at once. A rule in `globals.css` already turns off view transition animations under reduced motion, and the lead photo morph (spec 0013) already uses the browser's view transitions, so that feature is in use here.

Spec 0004 left the theme change as a plain color switch and feature 21 only asked for "a smooth theme change". This feature asks for a specific, premium look: ink spreading across the whole viewport, using the destination theme's own colors, not a fade, circle or straight wipe, with no flicker, layout shift or blocked taps, and instant under reduced motion.

> The reference video was not available while writing this spec, so the exact shape and pacing are tuned by eye after the first build (see Follow-up).

## Requirements

**User stories**:
- As a person using Moments, I want the theme to flow across the screen like ink when I switch, so that changing theme feels like a moment of care and not a flat swap.
- As a person who asked their device for less motion, I want the theme to change instantly.

**Acceptance criteria** (the contract, each one independently checkable):
- **AC-1**: In a browser that supports view transitions with motion allowed, pressing a theme control makes the new theme spread from that control until the whole viewport shows it, taking 1.0 to 1.5 seconds (target 1.2).
- **AC-2**: The spreading shape is irregular and branching with uneven edges. It is never a circle, a fade or a straight wipe, and it only ever grows (no frame shows less ink than the one before, so nothing flickers or retreats).
- **AC-3**: The ink is the destination theme itself. No color value is added for it: switching to dark spreads the dark `--background` and its content, switching to light spreads the light one. Accent colors are untouched.
- **AC-4**: Both directions (light to dark, dark to light) behave the same way, spreading the destination theme from the pressed control.
- **AC-5**: Everything changes together: backgrounds, text, cards, borders and photos. After the ink passes, no element shows a half changed color, and there is no layout shift or scroll jump.
- **AC-6**: With reduced motion on, or in a browser without view transitions, the theme changes instantly with no mask and no delay.
- **AC-7**: The end result matches today: `data-theme` on `<html>`, the browser bar color tag, the browser cookie, the server cookie and the pressed state of the toggle all update exactly as before, from all three places that change theme.
- **AC-8**: During the run the page ignores taps (at most 1.5 seconds), it is fully usable the moment the run ends, keyboard focus stays on the control that was pressed, and nothing is logged as an error.
- **AC-9**: Pressing a theme control while a run is in progress ends the first run at once and starts a new one from the new control. The final theme always matches the last press, and the page is never left in a switching state.
- **AC-10**: If the ink strip has not loaded when a control is pressed, the theme switches instantly. The press never waits for the strip.
- **AC-11**: The ink strip is at most 700 KB, loads only after the page is idle (never blocks first paint), and the run stays smooth on a mid range phone (checked by hand).
- **AC-12**: At any viewport size and from any origin, including a corner, the last frame covers the whole viewport.

## Options considered

### Option 1: View Transition with a sprite mask

The browser freezes the old page and reveals the new theme through a mask. The mask is a strip of pre drawn ink frames (a sprite), stepped through by a CSS animation.

**Pros**:
- Truly organic, branching shapes with rough edges, drawn offline with as much detail as wanted.
- Almost no work per frame in the browser, and the whole page changes together.
- Reuses existing view transition support and the existing single `applyTheme` entry.

**Cons**:
- A built asset (about 0.5 MB) must be generated and committed.
- Frames step at about 27 per second, so it reads as hand inked, not as perfectly smooth morphing.

### Option 2: View Transition with a live SVG displacement

Same reveal, but a growing shape is warped live by an SVG noise filter.

**Pros**:
- No asset to build, and the look can be changed in code.

**Cons**:
- A full screen filter every frame can stutter on older phones.
- Hard to control the branching look.

### Option 3: Canvas ink overlay

Draw ink on a canvas above the page in the destination background color, swap the theme underneath, then remove the canvas.

**Pros**:
- Works in every browser.

**Cons**:
- The page does not truly transform through the ink, a small pop is possible, and elements with a different color than the background change with no ink at all.

## Decision

**Chosen option**: Option 1: View Transition with a sprite mask

The theme change runs inside `document.startViewTransition`, revealing the new page through a stepped ink sprite mask that grows from the pressed control; unsupported browsers and reduced motion switch instantly.

## Rationale

The brief wants the whole interface to transform through ink, in the destination theme's own colors, with no hardcoded palette. Only a view transition reveals the real new page, so every token, text and card is "inside the ink" with no color to define (Option 3 cannot do this). A sprite beats a live filter because organic branching is hard to get from noise filters and the cost lands on every frame of a phone, while a sprite is a build time cost paid once. The stepping is the honest tradeoff and suits an ink feel. The reduced motion and unsupported paths both reuse the instant switch the app has today, so there is one fallback to keep correct.

## Feature design

**Data model sketch**: None. No database or stored data changes. The theme cookie and `data-theme` attribute are untouched.

**State transitions**: One run is `idle → switching → idle`.
- `idle → switching`: a press when motion is allowed, view transitions exist and the strip is ready.
- `switching → switching`: another press ends the current run and begins a new one.
- `switching → idle`: the run finishes, is skipped, or fails.
- Any other press path (reduced motion, no support, strip not ready) applies the theme directly and stays `idle`.

**Pieces** (the interface):

| Piece | Where | What it does |
|---|---|---|
| `inkAlpha(u, v, t)` | `src/lib/ink-field.ts` | Pure function, tile coordinates `u, v` in -1 to 1 and progress `t` in 0 to 1, returns 0 to 1 ink coverage. Deterministic (fixed seed). |
| `pnpm ink:build` | `scripts/make-ink.ts`, uses `sharp` | Draws 32 frames of 384 by 384 pixels from `inkAlpha`, joins them into one strip, writes `public/ink/ink-sprite.webp` (white with alpha, no color). |
| `changeThemeWithInk(apply, origin)` | `src/lib/ink-transition.ts` (client only) | Decides ink or instant, sets the origin and size, runs the view transition, guarantees `apply` runs once, cleans up. |
| `preloadInk()` | `src/lib/ink-transition.ts` | After idle, loads and decodes the strip once and records that it is ready. |
| `applyTheme(theme, origin?)` | `src/components/ui/theme-toggle.tsx` | Same work as today, now wrapped by `changeThemeWithInk`. The three callers pass the center of the pressed control. |
| `html.theme-ink` rules | `src/app/globals.css` | The mask, its stepped animation, the switch off of the default crossfade and of color transitions while a run is active. |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Ink starts | Origin x and y in pixels | Center of `getBoundingClientRect()` of the pressed control (passed by the caller; a keyboard press uses the same rect, so it needs no pointer data) |
| Ink starts | Tile size `D` in pixels | Twice the largest distance from the origin to a viewport corner, from `document.documentElement.clientWidth` and `clientHeight`, rounded up |
| Ink plays | Duration | CSS token `--ink-duration`, set to 1200ms in `globals.css` |
| Ink plays | Frame count | Constant 32 shared by the build script, the CSS and the helper (one exported constant, written into CSS as `--ink-frames`) |
| Ink plays | Color of the ink | The new page itself, from the existing tokens for the destination theme. No value is stored for it |
| Run begins | Direction and destination | The `theme` argument of `applyTheme` |
| Run begins | Motion allowed | `window.matchMedia("(prefers-reduced-motion: reduce)")` read at press time |
| Run begins | Browser support | `typeof document.startViewTransition === "function"` |
| Run begins | Strip ready | Module flag set by `preloadInk()` after the image decodes |

**How a press runs** (the order, so nothing is left to invent):
1. `applyTheme` decides: if reduced motion, no support, or strip not ready, run `apply` directly and stop.
2. If a run is active, call `skipTransition()` on it.
3. Set `--ink-x`, `--ink-y`, `--ink-d` on `<html>` and add the class `theme-ink` (which also turns off color transitions, so the new snapshot is not captured mid blend).
4. Call `document.startViewTransition(apply)`. `apply` sets `data-theme`, the browser bar tag and the browser cookie, all synchronously.
5. After `startViewTransition` returns, send the server cookie save, as today.
6. When `finished` settles (done, skipped or failed), remove the class and the three properties. If `startViewTransition` throws, run `apply` directly. `apply` runs once, guarded by a flag.

**The mask** (CSS, sketch):
- `html.theme-ink::view-transition-old(root)` and `::view-transition-new(root)` get `animation: none` and `mix-blend-mode: normal`, so there is no crossfade.
- `html.theme-ink::view-transition-new(root)` gets `mask-image: url(/ink/ink-sprite.webp)` (and the `-webkit-` form), `mask-repeat: no-repeat`, `mask-size: calc(var(--ink-d) * 32) var(--ink-d)`, and an animation of `mask-position` from frame 0 to frame 31, centered on the origin, with `steps(32, jump-none)` over `--ink-duration`, `forwards`.
- Frame 0 is almost empty (a small blot at the center) and frame 31 is fully opaque over the whole tile. The tile is the size of the viewport diagonal reach, so any origin is covered (AC-12).
- Scoping everything to `html.theme-ink` keeps the lead photo morph (spec 0013) untouched.

**The ink shape** (RECOMMEND, settled here): the field is a distance from the center, pulled outward by a smooth noise of the angle (long branches that reach further) and roughened by a fractal noise (uneven edges), with a small warp so edges curl. A pixel is inked when its field value is below the progress, so each frame contains the one before (AC-2). Progress eases out (fast start, slow finish) like ink soaking in. The edge is softened over about 1 percent of the tile. The seed is fixed so the build is repeatable.

**Key invariants**:
- The sprite contains no color information, so no palette can drift from the tokens.
- Every frame contains the previous frame; the last frame is fully opaque over the tile.
- `apply` runs exactly once per press, whatever path is taken.
- The class `theme-ink` is only present while a run is active.
- `applyTheme` keeps working when `origin` is missing (instant switch).

**Security model**: None needed. It is client only presentation, takes no user input, and stores nothing new. The static asset is public and contains no data.

**Configuration required**: None. The new `ink:build` script is added to `package.json` beside `icons:build`. No new dependency (`sharp` and `tsx` are already installed).

**Critical test scenarios** (each maps to an acceptance criterion):
- Frame growth: for many sample points, `inkAlpha` never decreases as `t` rises, is near 0 at `t = 0` for most of the tile, and is 1 everywhere at `t = 1`, verifies **AC-2**, **AC-12**
- Not a circle: the covered area at mid progress differs from a perfect disc by a clear margin (rough measure), verifies **AC-2**
- Happy path: with `startViewTransition` stubbed, a press sets the origin and size, adds `theme-ink`, runs `apply` once and removes everything when `finished` resolves, verifies **AC-1**, **AC-7**, **AC-8**
- Reduced motion and no support: `apply` runs directly and `startViewTransition` is not called, verifies **AC-6**
- Strip not ready: `apply` runs directly, verifies **AC-10**
- Rapid presses: the second press skips the first, the last theme wins, the class is removed at the end, verifies **AC-9**
- `startViewTransition` throws: `apply` still runs once, verifies **AC-6**, **AC-7**
- Entry points: the Settings toggle, the auth toggle and the account menu each call `applyTheme` with the control's origin, and the existing theme tests still pass, verifies **AC-7**
- By hand (the look): colors, no flicker, no layout shift, focus, corners, and a mid range phone, verifies **AC-3** to **AC-5**, **AC-8**, **AC-11**

## Build plan

Approach: Skateboard. First make something that works end to end on the thinnest path, then improve the look.

1. Write `ink-field.ts` and `scripts/make-ink.ts`, add `ink:build`, run it and commit `public/ink/ink-sprite.webp`, with the field tests, satisfies **AC-2**, **AC-3**, **AC-11**, **AC-12**
2. Write `ink-transition.ts` (decision, origin and size, run, cleanup, preload), add the `html.theme-ink` rules and `--ink-duration`, wire `applyTheme` and the three callers to pass the control's center, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-7**
3. Edge cases: reduced motion, no support, strip not ready, rapid presses, a throw, focus and the no color transition guard, with the helper tests, satisfies **AC-6**, **AC-8**, **AC-9**, **AC-10**
4. Tune the look and pacing by eye against your reference, check the size budget, run the hand checks (Chrome, Safari, Firefox, a phone at 360, 768 and 1280 wide, both directions, corners), note it on the Styleguide, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-11**

## Consequences

**Positive**:
- The theme change becomes a signature moment with no new colors and no change to the toggle or token system.
- One entry point (`applyTheme`) means all three places get it for free, and the old instant path stays as the fallback.

**Negative / tradeoffs**:
- A new committed binary asset of up to 700 KB, regenerated by `pnpm ink:build` whenever the look changes.
- The page ignores taps for about 1.2 seconds during a run.
- Frames step at about 27 per second, which is a deliberate hand inked feel, not perfectly smooth.
- The sprite is stretched up to a tile of a couple of thousand pixels on large screens, so edges soften; the 384 pixel frames are chosen to keep that acceptable and are tuned in step 4.

**Neutral**:
- The strip loads after the page is idle, so a press in the first moments after load switches instantly.
- Firefox and Safari run it if they support view transitions; others get the instant switch.

## Follow-up

- [ ] Compare against your reference video and tune branch length, edge roughness, pacing and frame count (done inside build step 4). The video was not available when this was written.
- [ ] Feature 21 (motion) should not add a second theme animation. Its row already points here.
